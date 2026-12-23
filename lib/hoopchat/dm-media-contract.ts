// WS9-C: pure, platform-neutral contract for DM media on web.
// Free basic messaging includes photos and voice — nothing here sits behind a paid tier.
import {dmId} from "./dm1-contract";

export const DM_MEDIA_BUCKET="hoop-dm-media";
export const DM_PHOTO_LONG_EDGE=2048;
export const DM_PHOTO_RENDITION_LONG_EDGE=640;
export const DM_VOICE_MAX_SECONDS=300; // 5:00 hard cap
export const DM_VOICE_WARN_SECONDS=270; // warning at 4:30
export const DM_MEDIA_SIGNED_URL_TTL_SECONDS=120;
export const DM_PRESENCE_TOUCH_MIN_INTERVAL_MS=60000; // at most one touch per 60s
export const DM_TYPING_BROADCAST_THROTTLE_MS=2000;
export const DM_TYPING_VISIBLE_WINDOW_MS=4000;
export const DM_VIDEO_GATE_COPY="Video messages aren't available yet — photos and voice work now";
export const DM_VOICE_UNAVAILABLE_COPY="Voice recording isn't available in this browser — you can still send photos and text.";
export const DM_MEDIA_SEND_FAILED_COPY="Media couldn't be sent. Check your connection and retry.";

/** Storage path contract: <conversation_id>/<sender_id>/<attachment_id>/<file> */
export function dmMediaStoragePath(conversationId:string,senderId:string,attachmentId:string,fileName:string):string{
 if(!dmId(conversationId)||!dmId(senderId)||!dmId(attachmentId))throw Error("Media path could not be verified.");
 const dot=fileName.lastIndexOf(".");
 const ext=dot>0?fileName.slice(dot+1).toLowerCase().replace(/[^a-z0-9]/g,"").slice(0,8):"";
 return conversationId+"/"+senderId+"/"+attachmentId+"/media"+(ext?"."+ext:"");
}
export function dmMediaRenditionPath(storagePath:string):string{
 const dot=storagePath.lastIndexOf(".");
 return (dot>0?storagePath.slice(0,dot):storagePath)+"-rendition.jpg";
}
/** Normalized waveform peaks (0..1) from real amplitude samples. */
export function dmMediaPeaks(samples:ArrayLike<number>,buckets=48):number[]{
 const out:number[]=[];if(!samples.length||buckets<1)return out;
 const size=Math.ceil(samples.length/buckets);
 for(let b=0;b<buckets;b++){
  let peak=0;const start=b*size;
  for(let i=start;i<Math.min(samples.length,start+size);i++)peak=Math.max(peak,Math.abs(samples[i]||0));
  out.push(Math.min(1,Math.max(0.04,peak)));
 }
 return out;
}
export function dmMediaTime(totalSeconds:number):string{
 const s=Math.max(0,Math.floor(Number.isFinite(totalSeconds)?totalSeconds:0));
 return Math.floor(s/60)+":"+String(s%60).padStart(2,"0");
}
