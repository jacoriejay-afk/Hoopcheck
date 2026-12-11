// Approved one-operation worker entry point. All transitions and retries are fenced by the existing RPCs.
import { pathToFileURL } from "node:url";
import { processScopedGroupVideoSource, reconcileScopedGroupVideo } from "../lib/server/scoped-group-video-worker.mjs";
import { videoSourceBucket } from "../lib/server/scoped-group-video-source.mjs";

export async function run({env=process.env,mode,mediaId,createClient,source=processScopedGroupVideoSource,reconcile=reconcileScopedGroupVideo}={}) {
  if (env.HOOPCHECK_SCOPED_VIDEO_WORKER_ENABLED!=="true" || env.HOOPCHECK_SCOPED_VIDEO_PROVIDER_ACCEPTED!=="true" ||
      env.HOOPCHECK_SCOPED_VIDEO_SOURCE_PROVIDER_ACCEPTED!=="true") return "held";
  const origin=env.SUPABASE_URL||env.NEXT_PUBLIC_SUPABASE_URL,key=env.SUPABASE_SERVICE_ROLE_KEY;
  if (!["source","moderation"].includes(mode) || typeof mediaId!=="string" || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(mediaId) ||
      !origin || origin!==env.HOOPCHECK_APPROVED_GROUP_VIDEO_PROJECT_URL || !/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(origin) ||
      !key || /\s/.test(key)) throw Error("Invalid group video worker configuration");
  const factory=createClient??(await import("@supabase/supabase-js")).createClient;
  const client=factory(origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
  const bucket=await client.storage.getBucket(videoSourceBucket);
  if (bucket.error || bucket.data?.id!==videoSourceBucket || bucket.data.public!==false) throw Error("Private group video bucket unavailable");
  return (mode==="source"?source:reconcile)({client,mediaId,env});
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url) {
  try { console.log("group_video_worker: "+await run({mode:process.argv[2],mediaId:process.argv[3]})); }
  catch { console.error("group_video_worker: requires reconciliation"); process.exitCode=2; }
}
