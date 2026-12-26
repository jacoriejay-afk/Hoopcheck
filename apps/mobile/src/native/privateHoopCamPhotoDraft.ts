import { guardNativeFileAccess } from "./reviewRawEffects.ts";
import {Directory,File,Paths} from "expo-file-system";
import {randomUUID} from "expo-crypto";
import {Platform} from "react-native";
import {supabase} from "../lib/supabase";
import {discardCameraFile,isCameraCacheFile} from "./cameraCapture";
import type {Photo} from "./mediaTypes";
import {readWithDeadline} from "./readDeadline";
const locks=new Set<string>();
const fail=()=>Error("Private photo draft unavailable.");
function folder(owner:string){if(Platform.OS==="web"||!/^[0-9a-f-]{36}$/i.test(owner))throw fail();return guardNativeFileAccess(()=>new Directory(Paths.cache,"hoopcheck-private-photo-drafts",owner));}
async function verify(owner:string,current:()=>boolean){guardNativeFileAccess(()=>undefined);if(!current())throw fail();const {data,error}=await readWithDeadline(()=>supabase.auth.getSession());if(error||data.session?.user.id!==owner||!current())throw fail();return data.session.access_token;}
async function exclusive<T>(owner:string,work:()=>Promise<T>){if(locks.has(owner))throw fail();locks.add(owner);try{return await work();}finally{locks.delete(owner);}}
type Metadata={owner:string;size:number;width:number;height:number;caption:string;originHint?:Photo["originHint"]};
function parse(value:unknown,owner:string):Metadata{const m=value as Metadata;if(!m||m.owner!==owner||!Number.isSafeInteger(m.size)||m.size<1||m.size>750000||![m.width,m.height].every(n=>Number.isSafeInteger(n)&&n>0&&n<=1920)||typeof m.caption!=="string"||m.caption.length>2000||(m.originHint!==undefined&&!["generated","edited"].includes(m.originHint)))throw fail();return m;}
export async function savePrivatePhotoDraft(owner:string,photo:Photo,caption:string,current:()=>boolean){return exclusive(owner,async()=>{await verify(owner,current);if(!isCameraCacheFile(photo.uri))throw fail();const m=parse({owner,size:photo.size,width:photo.width,height:photo.height,caption,originHint:photo.originHint},owner),dir=folder(owner);if(dir.exists)throw Error("A saved photo draft already exists. Delete it before saving another.");let created=false;try{dir.create({intermediates:true});created=true;const output=guardNativeFileAccess(()=>new File(dir,"photo.jpg"));guardNativeFileAccess(()=>new File(photo.uri)).copy(output);if(output.size!==m.size)throw fail();await verify(owner,current);const manifest=guardNativeFileAccess(()=>new File(dir,"draft.json"));manifest.create();manifest.write(JSON.stringify(m));await verify(owner,current);}catch(e){if(created)try{dir.delete();}catch{}throw e;}});}
// Owner-only, no-copy preview of the already saved photo; caption and edit metadata stay private.
export async function readPrivatePhotoDraftSummary(owner:string,current:()=>boolean){
 return exclusive(owner,async()=>{
  const session=await verify(owner,current);if(!session)throw fail();
  const dir=folder(owner);if(!dir.exists)return null;
  const manifest=guardNativeFileAccess(()=>new File(dir,"draft.json"));
  if(!manifest.exists||manifest.size<1||manifest.size>16000)throw fail();
  const m=parse(JSON.parse(await readWithDeadline(()=>manifest.text())),owner);
  const source=guardNativeFileAccess(()=>new File(dir,"photo.jpg"));
  if(!source.exists||source.size!==m.size)throw fail();
  if(await verify(owner,current)!==session||!current())throw fail();
  const savedAtMs=manifest.modificationTime;
  return {uri:source.uri,savedAtMs:typeof savedAtMs==="number"&&Number.isFinite(savedAtMs)&&savedAtMs>0&&savedAtMs<=Date.now()?savedAtMs:null};
 });
}
export async function restorePrivatePhotoDraft(owner:string,current:()=>boolean){return exclusive(owner,async()=>{await verify(owner,current);const dir=folder(owner);if(!dir.exists)return null;const manifest=guardNativeFileAccess(()=>new File(dir,"draft.json"));if(!manifest.exists||manifest.size<1||manifest.size>16000)throw fail();const m=parse(JSON.parse(await readWithDeadline(()=>manifest.text())),owner),source=guardNativeFileAccess(()=>new File(dir,"photo.jpg"));if(!source.exists||source.size!==m.size)throw fail();const target=guardNativeFileAccess(()=>new File(Paths.cache,"hoopcam-photo-resume-"+randomUUID()+".jpg"));try{source.copy(target);await verify(owner,current);if(target.size!==m.size)throw fail();const photo:Photo={uri:target.uri,name:"photo.jpg",type:"image/jpeg",size:m.size,width:m.width,height:m.height,originHint:m.originHint};return {photo,caption:m.caption};}catch(e){discardCameraFile(target.uri);throw e;}});}
export async function deletePrivatePhotoDraft(owner:string,current:()=>boolean){return exclusive(owner,async()=>{await verify(owner,current);const dir=folder(owner);if(dir.exists)dir.delete();});}
