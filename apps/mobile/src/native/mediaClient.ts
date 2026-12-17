import type { NativeMediaFetch } from "./firstPartyJsonTypes.ts";
import { requirePublicationAck } from "./publicationReceiptCore.ts";
import {appendFeedDirectoryTag,type FeedDirectoryTag} from "./feedDirectoryTag.ts";
import { appendPostLocation } from "./feedClient.ts";
import type { Photo, Video } from "./mediaTypes.ts";
import { classifyFeedPublication } from "./publicationResult.ts";
import { awaitAbortable } from "./awaitAbortable.ts";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function originUrl(origin: string, path: string) {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") throw new Error("Media service configuration is invalid.");
  url.pathname = path; return url;
}
export class PublicationUnconfirmed extends Error {}
export type MediaTransport = {
  photoBody: (photo: Photo) => Promise<Blob>;
  uploadVideo: (url: string, headers: Record<string, string>, video: Video, signal: AbortSignal) => Promise<{ status: number }>;
  request?: NativeMediaFetch;
};
export async function publishMediaPost(api: string, project: string, owner: string, token: string, caption: string, photos: Photo[], video: Video | null, signal: AbortSignal, transport: MediaTransport, location = "", publicationId?:string,directoryTag?:FeedDirectoryTag) {
  const target = originUrl(api, "/api/hoopfeed/moderate");
  const storage = originUrl(project, "/storage/v1/object/upload/sign/");
  if (!uuid.test(owner) || !token || caption.trim().length > 2000 || (video && !caption.trim()) || (!photos.length && !video) || photos.length > 4 || (photos.length && video)) throw new Error("Choose up to four photos or one video with a caption.");
  if (photos.some(photo => photo.type !== "image/jpeg" || !Number.isSafeInteger(photo.size) || photo.size < 1 || photo.size > 750000) || photos.reduce((total, photo) => total + photo.size, 0) > 3000000) throw new Error("Choose smaller photos before posting.");
  if (video && (!["video/mp4", "video/webm", "video/quicktime"].includes(video.type) || !Number.isSafeInteger(video.size) || video.size < 1 || video.size > 50 * 1024 * 1024)) throw new Error("Choose a supported video up to 50 MB.");
  const request = transport.request ?? fetch;
  const headers = { Authorization: `Bearer ${token}` };
  let uploadPath: string | null = null, moderationStarted = false, definitiveRejection = false, transferUnconfirmed = false;
  const cancelled = "Media upload was cancelled. Your draft is unchanged.";
  const ensureActive = () => { if (signal.aborted) throw new Error(cancelled); };
  try {
    ensureActive();
    const form = new FormData(); form.append("kind", "post"); form.append("post_kind", "discussion"); form.append("audience", "community"); form.append("text", caption.trim()); appendPostLocation(form,location); appendFeedDirectoryTag(form,directoryTag); if(publicationId)form.append("publication_id",publicationId);
    // At most four already-size-validated local photos. Read them concurrently,
    // preserving original attachment order and the existing cancellation boundary.
    ensureActive();
    const photoBodies = await awaitAbortable(() => Promise.all(photos.map(async photo => { ensureActive(); return transport.photoBody(photo); })), signal, cancelled);
    ensureActive();
    for (let index = 0; index < photoBodies.length; index++) {
      form.append(index === 0 ? "image" : "images", photoBodies[index], "photo.jpg");
    }
    if (video) {
      const response = await awaitAbortable(() => request(originUrl(api, "/api/hoopfeed/video-upload"), { method: "POST", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ content_type: video.type, size: video.size }), cache: "no-store", redirect: "error", signal }), signal, cancelled);
      if (response.redirected || (response.url && response.url !== originUrl(api, "/api/hoopfeed/video-upload").toString())) throw new Error("Video upload could not be authorized. Your draft is unchanged.");
      const ticket = await awaitAbortable(() => response.json().catch(() => null), signal, cancelled);
      const extension = video.type === "video/mp4" ? "mp4" : video.type === "video/webm" ? "webm" : "mov";
      const parts = typeof ticket?.path === "string" ? ticket.path.split("/") : [];
      if (!response.ok || ticket?.mode !== "private" || ticket.bucket !== "hoopfeed-private-videos" || parts.length !== 2 || parts[0] !== owner || !parts[1].endsWith(`.${extension}`) || !uuid.test(parts[1].slice(0, -(extension.length + 1))) || typeof ticket.token !== "string" || !ticket.token || ticket.token.length > 8192) throw new Error("Video upload could not be authorized. Your draft is unchanged.");
      uploadPath = ticket.path;
      ensureActive();
      storage.pathname += "hoopfeed-private-videos/" + uploadPath; storage.searchParams.set("token", ticket.token);
      // An abort-ignoring native transfer may still be writing this private object.
      // Do not race it with deletion; the server must reconcile any orphan.
      transferUnconfirmed = true;
      const uploaded = await awaitAbortable(() => transport.uploadVideo(storage.toString(), { "Content-Type": video.type, "x-upsert": "false", "cache-control": "max-age=31536000" }, video, signal), signal, cancelled);
      transferUnconfirmed = false;
      if (uploaded.status < 200 || uploaded.status >= 300) throw new Error("Video upload failed. Your draft is unchanged.");
      form.append("video_path", "hoopfeed-private-videos/" + uploadPath); form.append("video_type", video.type);
    }
    ensureActive(); moderationStarted = true;
    const response = await awaitAbortable(() => request(target, { method: "POST", headers, body: form, cache: "no-store", redirect: "error", signal }), signal, cancelled);
    if (response.redirected || (response.url && response.url !== target.toString())) throw new PublicationUnconfirmed("Publication could not be confirmed. Refresh before retrying; your draft is kept.");
    const result = await awaitAbortable(() => response.json().catch(() => null), signal, cancelled);
    ensureActive();
    const outcome = classifyFeedPublication(response.status, result?.allowed);
    if (outcome === "published") { requirePublicationAck(publicationId,result); return publicationId ? result.post_id as string : null; }
    definitiveRejection = outcome === "rejected";
    if (!definitiveRejection) throw new PublicationUnconfirmed("Publication could not be confirmed. Refresh and review your feed before creating another post. Your draft is kept.");
    throw new Error(typeof result?.message === "string" ? result.message.slice(0, 300) : "This media could not be published. Your draft is unchanged.");
  } catch (error) {
    // Never remove a file after an uncertain moderation response: the server may
    // already have published it. The cleanup endpoint independently rejects
    // referenced objects and only accepts this captured user's upload paths.
    if (uploadPath && !transferUnconfirmed && (!moderationStarted || definitiveRejection)) {
      const cleanup = new AbortController(); const deadline = setTimeout(() => cleanup.abort(), 10000);
      try { await awaitAbortable(() => request(originUrl(api, "/api/hoopfeed/video-cleanup"), { method: "DELETE", headers: { ...headers, "Content-Type": "application/json" }, body: JSON.stringify({ path: uploadPath }), redirect: "error", cache: "no-store", signal: cleanup.signal }), cleanup.signal, "Cleanup could not be confirmed."); } catch { /* Private orphan can be retried/expired server-side; never claim deletion. */ }
      finally { clearTimeout(deadline); }
    }
    if (moderationStarted && !definitiveRejection && !(error instanceof PublicationUnconfirmed)) throw new PublicationUnconfirmed("Publication could not be confirmed. Refresh and review your feed before creating another post. Your draft is kept.");
    throw error;
  }
}
