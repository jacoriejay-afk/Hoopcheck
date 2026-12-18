export type CommentAttachmentKind = "photo" | "gif" | "sticker";
export const COMMENT_ATTACHMENT_LIMIT = 2 * 1024 * 1024;
export const COMMENT_ATTACHMENT_ACCEPT = {
  photo: "image/jpeg,image/png,image/webp",
  gif: "image/gif",
  sticker: "image/png,image/webp",
} as const;
export function commentAttachmentAllowed(kind: CommentAttachmentKind, type: string, size: number) {
  return Number.isSafeInteger(size) && size > 0 && size <= COMMENT_ATTACHMENT_LIMIT &&
    COMMENT_ATTACHMENT_ACCEPT[kind].split(",").includes(type.toLowerCase());
}
const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
export type CommentAttachmentOutcome = "committed" | "pending" | "rejected" | "conflict" | "unavailable";
export async function commentAttachmentOutcome(response: Pick<Response, "ok" | "status" | "json">): Promise<CommentAttachmentOutcome> {
  const result: unknown = await response.json().catch(() => null);
  if (!result || typeof result !== "object" || !("status" in result)) return "unavailable";
  if (response.ok && result.status === "committed" && "commentId" in result &&
      typeof result.commentId === "string" && idPattern.test(result.commentId)) return "committed";
  if (response.status === 409 && (result.status === "pending" || result.status === "conflict")) return result.status;
  if (response.status === 422 && result.status === "rejected") return "rejected";
  return "unavailable";
}
export const commentAttachmentMessage = {
  committed: "Comment published.",
  pending: "Safety review is still pending. Check again without creating another comment.",
  rejected: "This attachment did not pass safety review. Choose another file.",
  conflict: "Publication could not be confirmed. Reopen the comments to check before sending another.",
  unavailable: "The result could not be confirmed. Check again to retry this same submission.",
} satisfies Record<CommentAttachmentOutcome, string>;


export const COMMENT_ATTACHMENT_PATH = "/api/hoopfeed/comment-attachment";
export function commentAttachmentUrl(origin: string, mode?: "presence" | "read") {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/") throw new Error("Attachment unavailable");
  url.pathname = COMMENT_ATTACHMENT_PATH + (mode ? "/" + mode : "");
  return url.toString();
}
export function approvedCommentAttachmentIds(value: unknown, requested: readonly string[]) {
  if (!value || typeof value !== "object" || !("commentIds" in value) || !Array.isArray(value.commentIds) || value.commentIds.length > requested.length) return [];
  const allowed = new Set(requested.filter(id => idPattern.test(id)));
  return [...new Set(value.commentIds.filter((id): id is string => typeof id === "string" && allowed.has(id)))];
}

type PrivateResponse = Pick<Response, "status" | "headers" | "redirected" | "url" | "body" | "arrayBuffer">;
export async function privateCommentAttachmentImage(response: PrivateResponse, url: string, signal: AbortSignal) {
  const mime = response.headers.get("content-type") ?? "";
  const rawSize = response.headers.get("content-length");
  const size = rawSize && /^\d+$/.test(rawSize) ? Number(rawSize) : 0;
  if (response.redirected || response.url !== url || response.status !== 200 || signal.aborted ||
    !["image/jpeg","image/png","image/webp","image/gif"].includes(mime) ||
    !Number.isSafeInteger(size) || size <= 0 || size > COMMENT_ATTACHMENT_LIMIT) throw new Error("Attachment unavailable");
  let bytes: Uint8Array;
  if (typeof response.body?.getReader === "function") {
    const reader = response.body.getReader();
    bytes = new Uint8Array(size);
    let offset = 0, complete = false;
    try {
      while (!signal.aborted) {
        const part = await reader.read();
        if (part.done) { complete = true; break; }
        if (part.value.length > size-offset) throw new Error("Attachment unavailable");
        bytes.set(part.value, offset); offset += part.value.length;
      }
      if (offset !== size || !complete) throw new Error("Attachment unavailable");
    } finally {
      if (!complete) void reader.cancel().catch(() => {});
      reader.releaseLock();
    }
  } else bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length !== size || signal.aborted) throw new Error("Attachment unavailable");
  let binary = "";
  for(let i=0;i<bytes.length;i+=8192) binary += String.fromCharCode(...bytes.subarray(i,i+8192));
  return "data:"+mime+";base64,"+btoa(binary);
}
