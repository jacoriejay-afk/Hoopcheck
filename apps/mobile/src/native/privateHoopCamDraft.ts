import { guardNativeFileAccess } from "./reviewRawEffects.ts";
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
 return guardNativeFileAccess(()=>new Directory(Paths.cache,"hoopcheck-private-camera-drafts",owner.toLowerCase()));
}
async function verify(owner:string,current:()=>boolean){guardNativeFileAccess(()=>undefined);
 if(!validOwner(owner)||!current())throw unavailable();
 const {data,error}=await readWithDeadline(()=>supabase.auth.getSession());
 if(error||data.session?.user.id!==owner||!current())throw unavailable();
 return data.session.access_token;
}
async function exclusive<T>(owner:string,work:()=>Promise<T>){
 if(locks.has(owner))throw unavailable();
 locks.add(owner);try{return await work();}finally{locks.delete(owner);}
}
type Manifest={version:1;owner:string;extension:"mp4"|"mov";size:number;edit:HoopCamEdit;publishCaption?:string;savedAtMs?:number;durationMs?:number};
export type PrivateHoopCamDraftSummary={savedAtMs:number|null;durationMs:number|null};
const savedTime=(x:unknown):number|null=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=946684800000&&x<=Date.now()+60000?x:null;
const clipDuration=(x:unknown):number|null=>typeof x==="number"&&Number.isSafeInteger(x)&&x>=1&&x<=3600000?x:null;
function parseManifest(value:unknown,owner:string):Manifest{
 if(!value||typeof value!=="object"||Array.isArray(value))throw unavailable();
 const m=value as Manifest;
 if(m.version!==1||m.owner!==owner||!["mp4","mov"].includes(m.extension)||!Number.isSafeInteger(m.size)||m.size<1||m.size>50*1024*1024)throw unavailable();
 // The post caption is separate from the short, rendered overlay. Legacy
 // manifests have no post caption; an explicit empty string is valid.
 if(m.publishCaption!==undefined&&(typeof m.publishCaption!=="string"||m.publishCaption.length>2000))throw unavailable();
 return {version:1,owner,extension:m.extension,size:m.size,edit:validateHoopCamEdit(m.edit),...(m.publishCaption!==undefined?{publishCaption:m.publishCaption}:{}),savedAtMs:savedTime(m.savedAtMs)??undefined,durationMs:clipDuration(m.durationMs)??undefined};
}
const MAX_DRAFTS=5;
const LEGACY_DRAFT="legacy";
export function isPrivateHoopCamDraftId(id:unknown):id is string{
 return id===LEGACY_DRAFT||typeof id==="string"&&validOwner(id)&&id===id.toLowerCase();
}
type DraftFolder={id:string;dir:Directory};
export type PrivateHoopCamDraftItem=PrivateHoopCamDraftSummary&{id:string;unavailable?:true};
function draftFolders(owner:string):DraftFolder[]{
 const root=folder(owner);
 if(!root.exists)return [];
 const entries:DraftFolder[]=[];
 if(["draft.json","clip.mp4","clip.mov"].some(name=>guardNativeFileAccess(()=>new File(root,name)).exists))entries.push({id:LEGACY_DRAFT,dir:root});
 const collection=guardNativeFileAccess(()=>new Directory(root,"collection"));
 if(collection.exists){
  for(const dir of collection.list()){
   if(dir instanceof Directory&&dir.name!==LEGACY_DRAFT&&isPrivateHoopCamDraftId(dir.name))entries.push({id:dir.name,dir});
  }
 }
 if(entries.length>MAX_DRAFTS)throw unavailable();
 return entries;
}
async function readFolder(entry:DraftFolder,owner:string){
 const manifest=guardNativeFileAccess(()=>new File(entry.dir,"draft.json"));
 if(!manifest.exists||manifest.size<1||manifest.size>65536)throw unavailable();
 const metadata=parseManifest(JSON.parse(await readWithDeadline(()=>manifest.text())),owner);
 const source=guardNativeFileAccess(()=>new File(entry.dir,"clip."+metadata.extension));
 if(!source.exists||source.size!==metadata.size)throw unavailable();
 const summary:PrivateHoopCamDraftItem={id:entry.id,savedAtMs:metadata.savedAtMs??savedTime(manifest.modificationTime),durationMs:metadata.durationMs??null};
 return {entry,metadata,source,summary};
}
async function listFolders(owner:string){
 const entries=await Promise.all(draftFolders(owner).map(async entry=>{
  try{return await readFolder(entry,owner);}
  catch{return {entry,metadata:null,source:null,summary:{id:entry.id,savedAtMs:null,durationMs:null,unavailable:true as const}};}
 }));
 return entries.sort((a,b)=>(b.summary.savedAtMs??0)-(a.summary.savedAtMs??0)||a.entry.id.localeCompare(b.entry.id));
}
async function sameSession(owner:string,token:string,current:()=>boolean){
 if(!token||await verify(owner,current)!==token)throw unavailable();
}
/** Explicit cache-only save. Up to five independent, owner-scoped clips.
 * No media paths or publication consent are returned to the shelf. */
export async function savePrivateHoopCamDraft(owner:string,uri:string,edit:HoopCamEdit,current:()=>boolean,durationMs?:number,publishCaption?:string){
 return exclusive(owner,async()=>{
  const token=await verify(owner,current);
  const video=prepareCameraVideo(uri);
  if(draftFolders(owner).length>=MAX_DRAFTS)throw Error("Five HoopCam drafts are saved. Delete a selected draft before saving another.");
  const id=randomUUID().toLowerCase();
  if(!isPrivateHoopCamDraftId(id)||id===LEGACY_DRAFT)throw unavailable();
  const dir=guardNativeFileAccess(()=>new Directory(folder(owner),"collection",id));
  const metadata=parseManifest({version:1,owner,extension:video.type==="video/mp4"?"mp4":"mov",size:video.size,edit,publishCaption,savedAtMs:Date.now(),durationMs},owner);
  if(dir.exists)throw unavailable();
  let created=false;
  try{
   await sameSession(owner,token,current);
   dir.create({intermediates:true});created=true;
   const target=guardNativeFileAccess(()=>new File(dir,"clip."+metadata.extension));
   guardNativeFileAccess(()=>new File(uri)).copy(target);
   if(!target.exists||target.size!==video.size)throw unavailable();
   await sameSession(owner,token,current);
   const manifest=guardNativeFileAccess(()=>new File(dir,"draft.json"));manifest.create();manifest.write(JSON.stringify(metadata));
   await sameSession(owner,token,current);
   return id;
  }catch(error){if(created){try{dir.delete();}catch{/* Incomplete drafts cannot be resumed. */}}throw error;}
 });
}
/** Metadata-only list. The legacy single draft remains readable as its own item. */
export async function readPrivateHoopCamDraftSummaries(owner:string,current:()=>boolean):Promise<PrivateHoopCamDraftItem[]>{
 return exclusive(owner,async()=>{
  const token=await verify(owner,current);
  const entries=await listFolders(owner);
  await sameSession(owner,token,current);
  return entries.map(row=>row.summary);
 });
}
/** Compatibility for callers expecting a single summary, with no generated ID. */
export async function readPrivateHoopCamDraftSummary(owner:string,current:()=>boolean):Promise<PrivateHoopCamDraftSummary|null>{
 const [draft]=await readPrivateHoopCamDraftSummaries(owner,current);
 if(draft?.unavailable)throw unavailable();
 return draft?{savedAtMs:draft.savedAtMs,durationMs:draft.durationMs}:null;
}
/** Restore an independent working copy. A selected ID never falls back to another clip. */
export async function restorePrivateHoopCamDraft(owner:string,current:()=>boolean,id?:string){
 return exclusive(owner,async()=>{
  const token=await verify(owner,current);
  if(id!==undefined&&!isPrivateHoopCamDraftId(id))throw unavailable();
  const entries=await listFolders(owner);
  const row=id===undefined?entries.find(item=>item.metadata!==null):entries.find(item=>item.entry.id===id);
  await sameSession(owner,token,current);
  if(!row){if(id===undefined&&entries.length)throw unavailable();return null;}
  const {source,metadata}=row;
  if(!source||!metadata)throw unavailable();
  const target=guardNativeFileAccess(()=>new File(Paths.cache,"hoopcam-resume-"+randomUUID()+"."+metadata.extension));
  // Never discard a pre-existing working file if a generated path collides.
  // Only the path confirmed absent before this restore is eligible for cleanup.
  if(target.exists)throw unavailable();
  try{
   source.copy(target);
   const video=prepareCameraVideo(target.uri);
   if(video.size!==metadata.size)throw unavailable();
   await sameSession(owner,token,current);
   return {uri:video.uri,edit:metadata.edit,publishCaption:metadata.publishCaption??""};
  }catch(error){discardCameraFile(target.uri);throw error;}
 });
}
/** A multi-draft deletion must name the exact item; no bulk/implicit deletion. */
export async function deletePrivateHoopCamDraft(owner:string,current:()=>boolean,id?:string){
 return exclusive(owner,async()=>{
  const token=await verify(owner,current);
  if(id!==undefined&&!isPrivateHoopCamDraftId(id))throw unavailable();
  const entries=draftFolders(owner);
  if(id===undefined&&entries.length>1)throw Error("Choose the draft to delete in Creator Studio.");
  const row=id===undefined?entries[0]:entries.find(item=>item.id===id);
  await sameSession(owner,token,current);
  if(!row)return;
  if(row.id===LEGACY_DRAFT){
   // The legacy draft is at the owner root; never remove the new collection.
   for(const name of ["clip.mp4","clip.mov","draft.json"]){
    const file=guardNativeFileAccess(()=>new File(row.dir,name));if(file.exists)file.delete();
   }
  }else row.dir.delete();
 });
}

/** Run a local-only thumbnail read for the exact owner and draft. No URI leaks into list state. */
export async function withPrivateHoopCamDraftClip<T>(
 owner:string,id:string,current:()=>boolean,read:(uri:string)=>Promise<T>,
){
 const token=await verify(owner,current);
 if(!isPrivateHoopCamDraftId(id))throw unavailable();
 const entry=draftFolders(owner).find(row=>row.id===id);
 if(!entry)throw unavailable();
 const {source}=await readFolder(entry,owner);
 await sameSession(owner,token,current);
 const result=await read(source.uri);
 await sameSession(owner,token,current);
 return result;
}
