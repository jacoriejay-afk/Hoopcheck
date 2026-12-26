import { guardNativeFileAccess } from "./reviewRawEffects.ts";
import {Directory,File,Paths} from "expo-file-system";
import {Platform} from "react-native";
import {supabase} from "../lib/supabase";
import {isCameraCacheFile} from "./cameraCapture";
import {readWithDeadline} from "./readDeadline";
import {parseReelDraft,reelDraftExtensions,type ReelDraftMetadata,type ReelPlayerTag} from "./reelDraftPolicy";
import type {Video} from "./mediaTypes";
export type PrivateReelDraft={metadata:ReelDraftMetadata;video:Video};
const locks=new Set<string>();
const validOwner=(owner:string)=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(owner);
const fail=()=>Error("Private Reel draft unavailable.");
function folder(owner:string){if(!validOwner(owner)||Platform.OS==="web")throw fail();return guardNativeFileAccess(()=>new Directory(Paths.cache,"hoopcheck-private-reel-drafts",owner.toLowerCase()));}
async function verify(owner:string,current:()=>boolean){guardNativeFileAccess(()=>undefined);
 if(!current()||!validOwner(owner))throw fail();
 const {data,error}=await readWithDeadline(()=>supabase.auth.getSession());
 if(error||data.session?.user.id!==owner||!current())throw fail();
}
async function exclusive<T>(owner:string,work:()=>Promise<T>){if(locks.has(owner))throw Error("Another draft operation is in progress.");locks.add(owner);try{return await work();}finally{locks.delete(owner);}}
function localVideo(dir:Directory,metadata:ReelDraftMetadata):Video{
 const file=guardNativeFileAccess(()=>new File(dir,"clip."+reelDraftExtensions[metadata.type]));
 if(!file.exists||file.size!==metadata.size)throw fail();
 return {uri:file.uri,name:"video."+reelDraftExtensions[metadata.type],type:metadata.type,size:metadata.size,durationMs:metadata.durationMs};
}
/** One local cache slot per account. No storage grants, network uploads, or
 * publication calls. Cache may be evicted by the operating system. */
export async function savePrivateReelDraft(owner:string,video:Video,caption:string,current:()=>boolean,coverMs?:number,playerTags?:ReelPlayerTag[]):Promise<PrivateReelDraft>{
 return exclusive(owner,async()=>{
  await verify(owner,current);
  const metadata=parseReelDraft({version:1,owner,caption,type:video.type,size:video.size,durationMs:video.durationMs,createdAt:new Date().toISOString(),...(coverMs!==undefined?{coverMs}:{}),...(playerTags!==undefined?{playerTags}:{})},owner);
  if(!isCameraCacheFile(video.uri))throw Error("Choose a local camera or library video first.");
  const source=guardNativeFileAccess(()=>new File(video.uri)),dir=folder(owner);
  if(!source.exists||source.size!==metadata.size)throw fail();
  if(dir.exists)throw Error("A saved draft already exists. Resume or delete it before saving another.");
  let created=false;
  try{
   dir.create({intermediates:true});created=true;
   const destination=guardNativeFileAccess(()=>new File(dir,"clip."+reelDraftExtensions[metadata.type]));
   source.copy(destination);
   if(!destination.exists||destination.size!==metadata.size)throw fail();
   await verify(owner,current);
   const manifest=guardNativeFileAccess(()=>new File(dir,"draft.json"));manifest.create();manifest.write(JSON.stringify(metadata));
   await verify(owner,current);
   return {metadata,video:localVideo(dir,metadata)};
  }catch(error){if(created){try{dir.delete();}catch{/* Incomplete draft cannot be loaded. */}}throw error;}
 });
}
export async function loadPrivateReelDraft(owner:string,current:()=>boolean):Promise<PrivateReelDraft|null>{
 return exclusive(owner,async()=>{await verify(owner,current);const dir=folder(owner);if(!dir.exists)return null;
 const manifest=guardNativeFileAccess(()=>new File(dir,"draft.json"));if(!manifest.exists||manifest.size<1||manifest.size>16384)throw fail();
 const metadata=parseReelDraft(JSON.parse(await readWithDeadline(()=>manifest.text())),owner);
 const video=localVideo(dir,metadata);await verify(owner,current);return {metadata,video};});
}
export async function deletePrivateReelDraft(owner:string,current:()=>boolean,expectedCreatedAt?:string):Promise<void>{
 return exclusive(owner,async()=>{await verify(owner,current);const dir=folder(owner);if(!dir.exists)return;if(expectedCreatedAt!==undefined){const manifest=guardNativeFileAccess(()=>new File(dir,"draft.json"));if(!manifest.exists||manifest.size<1||manifest.size>16384)throw fail();const existing=parseReelDraft(JSON.parse(await readWithDeadline(()=>manifest.text())),owner);if(existing.createdAt!==expectedCreatedAt)throw fail();await verify(owner,current);}dir.delete();});
}

/** Resume may update the existing local manifest, but cannot change its clip. */
export async function updatePrivateReelDraft(owner:string,video:Video,caption:string,current:()=>boolean,coverMs?:number,playerTags?:ReelPlayerTag[]):Promise<PrivateReelDraft>{
 return exclusive(owner,async()=>{
  await verify(owner,current);const dir=folder(owner),manifest=guardNativeFileAccess(()=>new File(dir,"draft.json"));
  if(!manifest.exists||manifest.size<1||manifest.size>16384)throw fail();
  const old=await readWithDeadline(()=>manifest.text());const existing=parseReelDraft(JSON.parse(old),owner);
  const local=localVideo(dir,existing);
  if(local.uri!==video.uri||local.size!==video.size||local.type!==video.type||local.durationMs!==video.durationMs)throw fail();
  const next=parseReelDraft({...existing,caption,coverMs,playerTags},owner);
  await verify(owner,current);
  try{manifest.write(JSON.stringify(next));await verify(owner,current);return {metadata:next,video:local};}catch(error){try{manifest.write(old);}catch{/* Incomplete manifest remains unavailable. */}throw error;}
 });
}
