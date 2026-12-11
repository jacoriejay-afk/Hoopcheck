import { pathToFileURL } from "node:url";
import { cleanupScopedStorageObject, photoSourceBucket, scopedPhotoPath } from "../lib/server/scoped-group-photo-provider.mjs";
import { scopedVideoSourcePath, videoSourceBucket } from "../lib/server/scoped-group-video-source.mjs";
import { createScopedGroupVideoProvider } from "../lib/server/scoped-group-video-worker.mjs";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const providerId = /^[A-Za-z0-9_-]{8,120}$/;
const fail = () => Error("Group media cleanup requires reconciliation");
const workFields = ["mediaId", "directory", "groupId", "authorId", "submissionId", "mime", "videoState", "uploadId", "assetId"];

export async function run({ env = process.env, mediaId, createClient, provider } = {}) {
  if (env.HOOPCHECK_SCOPED_MEDIA_CLEANUP_ACCEPTED !== "true") return "held";
  const origin = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_ROLE_KEY;
  if (!uuid.test(mediaId ?? "") || !/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(origin ?? "") ||
      env.HOOPCHECK_APPROVED_GROUP_MEDIA_CLEANUP_PROJECT_URL !== origin || !key || /\s/.test(key)) throw fail();
  const factory = createClient ?? (await import("@supabase/supabase-js")).createClient;
  const client = factory(origin, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { fetch: (url, options) => fetch(url, { ...options, redirect: "error", signal: AbortSignal.timeout(15000) }) },
  });
  const readWork = async () => {
    const result = await client.rpc("fan_group_scoped_media_cleanup_work", { p_media: mediaId });
    if (result.error) throw fail();
    return result.data;
  };
  const work = await readWork();
  if (work === null) return "held";
  if (typeof work !== "object" || Object.keys(work).length !== workFields.length ||
      !workFields.every(field => Object.hasOwn(work, field)) || work.mediaId !== mediaId) throw fail();
  const video = work.mime === "video/mp4";
  const path = video ? scopedVideoSourcePath(work) : scopedPhotoPath(work);
  const bucket = video ? videoSourceBucket : photoSourceBucket;
  if (video ? env.HOOPCHECK_SCOPED_VIDEO_SOURCE_PROVIDER_ACCEPTED !== "true" :
      env.HOOPCHECK_SCOPED_PHOTO_PROVIDER_ACCEPTED !== "true") return "held";
  const hasUpload = ["issued", "transferring", "transferred", "moderation_creating", "moderation_submitted", "human_review", "flagged"].includes(work.videoState);
  const hasAsset = ["moderation_creating", "moderation_submitted", "human_review", "flagged"].includes(work.videoState);
  if ((!video && work.videoState !== null) || (!hasUpload && ![null, "reserved", "creating"].includes(work.videoState)) ||
      (hasUpload ? typeof work.uploadId !== "string" || !providerId.test(work.uploadId) : work.uploadId !== null) ||
      (hasAsset ? typeof work.assetId !== "string" || !providerId.test(work.assetId) : work.assetId !== null)) throw fail();

  const config = await client.storage.getBucket(bucket);
  if (config.error || config.data?.id !== bucket || config.data.public !== false) throw fail();
  const storage = client.storage.from(bucket);
  const assertCleanup = async () => {
    const latest = await readWork();
    return latest !== null && workFields.every(field => latest[field] === work[field]);
  };
  await cleanupScopedStorageObject({
    storage, proof: { path },
    guards: {
      assertCleanup,
      async readExactObject() {
        const result = await storage.info(path);
        if (result.error?.status === 404 && ["404", "NoSuchKey"].includes(result.error.statusCode)) return "absent";
        const info = result.data;
        if (result.error || info?.bucketId !== bucket || ![path, path.split("/").at(-1)].includes(info.name)) throw fail();
        return "owned";
      },
    },
  });
  if (work.videoState === "creating") return "provider_reconciliation_required";
  if (hasUpload) {
    const mux = provider ?? createScopedGroupVideoProvider({ env });
    if (!await assertCleanup() || await mux.remove(mediaId, work.uploadId, work.assetId) !== true) throw fail();
  }
  const result = await client.rpc("fan_group_scoped_media_cleanup_confirm", { p_media: mediaId, p_work: work });
  if (result.error || result.data !== true) throw fail();
  return "confirmed";
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try { console.log("group_media_cleanup: " + await run({ mediaId: process.argv[2] })); }
  catch { console.error("group_media_cleanup: requires reconciliation"); process.exitCode = 2; }
}
