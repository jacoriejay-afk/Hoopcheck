import type { SupabaseClient } from "@supabase/supabase-js";
import { pinFeedSession } from "../hoopfeed/feed-session.ts";

export type ScopedVideoViewProps = {
  directory: "men" | "women";
  clubId: string;
  groupId: string;
  userId: string;
  submissionId: string;
  mode: "member" | "review";
};

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const maxBytes = 50 * 1024 * 1024;
export async function getScopedGroupVideo(client: SupabaseClient, origin: string, props: ScopedVideoViewProps, signal: AbortSignal) {
  const {directory,clubId,groupId,userId,submissionId,mode}=props;
  if (!["men","women"].includes(directory) || ![clubId,groupId,submissionId].every(id=>uuid.test(id)) ||
    !["member","review"].includes(mode)) throw Error("Invalid group video.");
  const target=new URL(origin);
  if (target.protocol!=="https:"||target.username||target.password||target.pathname!=="/"||target.search||target.hash) throw Error("Video unavailable.");
  target.pathname="/api/fan-groups/scoped-video-source";
  target.search=new URLSearchParams({directory,clubId,groupId,submissionId,mode}).toString();
  const {header,verify}=await pinFeedSession(client,userId,signal);
  const response=await fetch(target.toString(),{headers:{Authorization:header},cache:"no-store",redirect:"error",signal});
  const length=Number(response.headers.get("content-length"));
  if (response.status!==200||response.redirected||response.url!==target.toString()||response.headers.get("content-type")!=="video/mp4"||
    !Number.isSafeInteger(length)||length<12||length>maxBytes) {
    await response.body?.cancel().catch(()=>{});
    throw Error("Video unavailable.");
  }
  let data: Uint8Array<ArrayBuffer>;
  if (response.body?.getReader) {
    const reader=response.body.getReader();
    let size=0;
    data=new Uint8Array(length);
    try {
      while (true) {
        const {done,value}=await reader.read();
        if (done) break;
        if (signal.aborted||value.byteLength>length-size) {
          await reader.cancel().catch(()=>{});
          throw Error("Video unavailable.");
        }
        data.set(value,size);
        size+=value.byteLength;
      }
      if (size!==length) throw Error("Video incomplete.");
    } finally { reader.releaseLock(); }
  } else {
    data=new Uint8Array(await response.arrayBuffer());
    if (data.byteLength!==length) throw Error("Video incomplete.");
  }
  await verify();
  return data;
}
