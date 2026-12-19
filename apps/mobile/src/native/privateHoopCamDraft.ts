import {Directory,File,Paths} from "expo-file-system";
import {randomUUID} from "expo-crypto";
import {Platform} from "react-native";
import {supabase} from "../lib/supabase";
import {discardCameraFile,prepareCameraVideo} from "./cameraCapture";
import {validateHoopCamEdit,type HoopCamEdit} from "./hoopCamEdit";
import {readWithDeadline} from "./readDeadline";

const locks=new Set<string>();
const unavailable=()=>Error("Private HoopCam draft unavailable.");
const validOwner=(owner:string)=>/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(owner);
function folder(owner:string){
 if(!validOwner(owner)||Platform.OS==="web")throw unavailable();
 return new Directory(Paths.cache,"hoopcheck-private-camera-drafts",owner.toLowerCase());
}
async function verify(owner:string,current:()=>boolean){
 if(!validOwner(owner)||!current())throw unavailable();
 const {data,error}=await readWithDeadline(()=>supabase.auth.getSession());
 if(error||data.session?.user.id!==owner||!current())throw unavailable();
 return data.session.access_token;
}
async function exclusive<T>(owner:string,work:()=>Promise<T>){
 if(locks.has(owner))throw unavailable();
 locks.add(owner);try{return await work();}finally{locks.delete(owner);}
}
type Manifest={version:1;owner:string;extension:"mp4"|"mov";size:number;edit:HoopCamEdit;savedAtMs?:number;durationMs?:number};
export type PrivateHoopCamDraftSummary={savedAtMs:number|null;durationMs:number|null};
const savedTime=(x:unknown):number|null=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=946684800000&&x<=Date.now()+60000?x:null;
const clipDuration=(x:unknown):number|null=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=1&&x<=3600000?x:null;
function parseManifest(value:unknown,owner:string):Manifest{
 if(!value||typeof value!=="object"||Array.isArray(value))throw unavailable();
 const m=value as Manifest;
 if(m.version!==1||m.owner!==owner||!["mp4","mov"].includes(m.extension)||!Number.isSafeInteger(m.size)||m.size<1||m.size>50*1024*1024)throw unavailable();
 return {version:1,owner,extension:m.extension,size:m.size,edit:validateHoopCamEdit(m.edit),savedAtMs:savedTime(m.savedAtMs)??undefined,durationMs:clipDuration(m.durationMs)??undefined};
}
/** Explicit local cache save. Never grants publication permission or saves consent.
 * An existing saved draft must be deleted explicitly before another is saved. */
export async function savePrivateHoopCamDraft(owner:string,uri:string,edit:HoopCamEdit,current:()=>boolean,durationMs?:number){
 return exclusive(owner,async()=>{
  await verify(owner,current);
  const video=prepareCameraVideo(uri),dir=folder(owner);
  const metadata=parseManifest({version:1,owner,extension:video.type==="video/mp4"?"mp4":"mov",size:video.size,edit,savedAtMs:Date.now(),durationMs},owner);
  if(dir.exists)throw Error("A saved HoopCam draft already exists. Delete it before saving another.");
  let created=false;
  try{
   dir.create({intermediates:true});created=true;
   const target=new File(dir,"clip."+metadata.extension);
   new File(uri).copy(target);
   if(!target.exists||target.size!==video.size)throw unavailable();
   await verify(owner,current);
   const manifest=new File(dir,"draft.json");manifest.create();manifest.write(JSON.stringify(metadata));
   await verify(owner,current);
  }catch(error){if(created){try{dir.delete();}catch{/* Incomplete drafts cannot be resumed. */}}throw error;}
 });
}
/** Read metadata only; never expose a saved path, overlay text or a video handle. */
export async function readPrivateHoopCamDraftSummary(owner:string,current:()=>boolean):Promise<PrivateHoopCamDraftSummary|null>{
 return exclusive(owner,async()=>{
  const token=await verify(owner,current);
  if(!token)throw unavailable();
  const dir=folder(owner);if(!dir.exists)return null;
  const manifest=new File(dir,"draft.json");
  if(!manifest.exists||manifest.size<1||manifest.size>65536)throw unavailable();
  const metadata=parseManifest(JSON.parse(await readWithDeadline(()=>manifest.text())),owner);
  const source=new File(dir,"clip."+metadata.extension);
  if(!source.exists||source.size!==metadata.size)throw unavailable();
  const savedAtMs=metadata.savedAtMs??savedTime(manifest.modificationTime);
  if(await verify(owner,current)!==token)throw unavailable();
  return {savedAtMs,durationMs:metadata.durationMs??null};
 });
}
/** Restore an independent working copy. Leaving the editor cannot delete the saved clip. */
export async function restorePrivateHoopCamDraft(owner:string,current:()=>boolean){
 return exclusive(owner,async()=>{
  await verify(owner,current);
  const dir=folder(owner);if(!dir.exists)return null;
  const manifest=new File(dir,"draft.json");
  if(!manifest.exists||manifest.size<1||manifest.size>65536)throw unavailable();
  const metadata=parseManifest(JSON.parse(await readWithDeadline(()=>manifest.text())),owner);
  const source=new File(dir,"clip."+metadata.extension);
  if(!source.exists||source.size!==metadata.size)throw unavailable();
  await verify(owner,current);
  const target=new File(Paths.cache,"hoopcam-resume-"+randomUUID()+"."+metadata.extension);
  try{
   if(target.exists)throw unavailable();
   source.copy(target);
   const video=prepareCameraVideo(target.uri);
   if(video.size!==metadata.size)throw unavailable();
   await verify(owner,current);
   return {uri:video.uri,edit:metadata.edit};
  }catch(error){discardCameraFile(target.uri);throw error;}
 });
}
export async function deletePrivateHoopCamDraft(owner:string,current:()=>boolean){
 return exclusive(owner,async()=>{
  await verify(owner,current);
  const dir=folder(owner);if(dir.exists)dir.delete();
 });
}
