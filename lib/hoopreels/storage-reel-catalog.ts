import { isReelId, resolveVideoSource, type StorageReelVideoSource } from "./video-source.ts";
import type { SupabaseClient } from "@supabase/supabase-js";

export type StorageReelManifestEntry = {
 postId:string;ownerId:string;fence:string;videoId:string;thumbnailId:string;
 videoVersion:string;thumbnailVersion:string;durationMs:number;width:number;height:number;
};
const version=(v:unknown):v is string=>typeof v==="string"&&v.length>0&&v.length<=1024&&!/\s/.test(v);
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const keys=["postId","ownerId","fence","videoId","thumbnailId","videoVersion","thumbnailVersion","durationMs","width","height"];
export function parseStorageReelManifest(input:unknown):StorageReelManifestEntry[]{
 if(!Array.isArray(input)||input.length>10)throw Error("Storage Reel manifest unavailable");
 const posts=new Set<string>(),fences=new Set<string>(),objects=new Set<string>();
 return input.map(e=>{
  if(!e||typeof e!=="object"||Object.keys(e).length!==keys.length||Object.keys(e).some(k=>!keys.includes(k))||
   ![e.postId,e.ownerId,e.fence,e.videoId,e.thumbnailId].every(isReelId)||
   e.videoId===e.thumbnailId||posts.has(e.postId)||fences.has(e.fence)||objects.has(e.videoId)||objects.has(e.thumbnailId)||
   !version(e.videoVersion)||!version(e.thumbnailVersion)||!integer(e.durationMs,1,60000)||
   !integer(e.width,1,1920)||!integer(e.height,1,1920)||Math.min(e.width,e.height)>1080)throw Error("Storage Reel manifest invalid");
  posts.add(e.postId);fences.add(e.fence);objects.add(e.videoId);objects.add(e.thumbnailId);
  return {postId:e.postId,ownerId:e.ownerId,fence:e.fence,videoId:e.videoId,thumbnailId:e.thumbnailId,videoVersion:e.videoVersion,
   thumbnailVersion:e.thumbnailVersion,durationMs:e.durationMs,width:e.width,height:e.height};
 });
}
export async function readStorageReelManifest(client:Pick<SupabaseClient,"rpc">){
 const r=await client.rpc("read_durable_storage_reel_catalog");
 if(r.error)throw Error("Storage Reel manifest unavailable");
 return parseStorageReelManifest(r.data);
}
export async function issueStorageReelCatalog(client:Pick<SupabaseClient,"rpc"|"storage">,entries:StorageReelManifestEntry[],visible:ReadonlyMap<string,string>,viewer:string,origin:string){
 // Once bounded delivery is armed, never issue reusable direct Storage URLs.
 // The bounded catalog must be separately integrated before cutover.
 if(process.env.HOOPREELS_BOUNDED_DELIVERY_ENABLED==="true")throw Error("Direct Storage Reel delivery held");
 const assets:StorageReelVideoSource[]=[],unavailablePostIds:string[]=[];
 if(!isReelId(viewer)||!["https://ucbdceaieyenljcwlhnj.supabase.co","https://oibsppyngtbfaitlxlvl.supabase.co"].includes(origin))throw Error("Storage Reel target unavailable");
 if(!entries.length)return {configured:true,assets,unavailablePostIds};
 const bucket=await client.storage.getBucket("hoopfeed-private-videos");
 if(bucket.error||bucket.data?.public!==false)throw Error("Storage Reel bucket unavailable");
 for(const entry of entries){
  if(visible.get(entry.postId)!==entry.ownerId)continue;
  try{
   const permit=await client.rpc("reserve_storage_reel_delivery",{p_post:entry.postId,p_fence:entry.fence,p_viewer:viewer});
   if(permit.error||permit.data!==true)throw Error("Storage Reel delivery held");
   const before=Date.now(),prefix="reel-processed/"+entry.ownerId+"/"+entry.postId+"/"+entry.fence+"/";
   const [video,poster]=await Promise.all(["video.mp4","thumbnail.jpg"].map(file=>client.storage.from("hoopfeed-private-videos").createSignedUrl(prefix+file,240)));
   if(video.error||poster.error||!video.data?.signedUrl||!poster.data?.signedUrl||
      new URL(video.data.signedUrl).origin!==origin||new URL(poster.data.signedUrl).origin!==origin)throw Error("Storage Reel signing held");
   const source=resolveVideoSource({provider:"storage",postId:entry.postId,ownerId:entry.ownerId,fence:entry.fence,
    videoUrl:video.data.signedUrl,posterUrl:poster.data.signedUrl,duration:entry.durationMs/1000,width:entry.width,height:entry.height,expiresAt:before+240000});
   if(!source||source.provider!=="storage")throw Error("Storage Reel signing held");
   const current=(await readStorageReelManifest(client)).find(e=>e.postId===entry.postId);
   if(!current||JSON.stringify(current)!==JSON.stringify(entry))throw Error("Storage Reel receipt changed");
   assets.push(source);
  }catch{unavailablePostIds.push(entry.postId);}
 }
 return {configured:true,assets,unavailablePostIds};
}
