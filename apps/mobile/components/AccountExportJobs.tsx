import { guardNativeExternalAction, guardNativeFileAccess } from "../src/native/reviewRawEffects";
import { firstPartyExportMediaFetch, firstPartyJsonFetch } from "../src/native/firstPartyJsonFetch";
import {useEffect,useRef,useState} from "react";
import {AppState,Platform,Text,View} from "react-native";
import {Directory,File,Paths} from "expo-file-system";
import * as Sharing from "expo-sharing";
import * as Crypto from "expo-crypto";
import {Button,GlassCard} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {supabase} from "../src/lib/supabase";
import {readWithDeadline} from "../src/native/readDeadline";
import {commentOriginalFilename,downloadCommentOriginal,loadCommentOriginals,type CommentOriginal,type CommentOriginals} from "../src/native/accountExportCommentMedia";
import {COMMENT_MEDIA_EXPORT_SCOPE,PRIVATE_CHAT_EXPORT_SCOPE,requestDurableExport,type ExportAction,type ExportJob} from "../src/native/accountExport";

import {loadExportMedia,downloadExportMediaToSink,type ExportMediaManifest,type ExportMediaItem} from "../src/native/accountExportMedia";
const commentMediaV9=process.env.EXPO_PUBLIC_ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED==="true";
const privateChatV10=process.env.EXPO_PUBLIC_ACCOUNT_EXPORT_PRIVATE_CHAT_V10_ENABLED==="true";
type ExportMode="standard"|"private-chat";
const mediaEnabled=process.env.EXPO_PUBLIC_ACCOUNT_EXPORT_MEDIA_ENABLED==="true";
const origin=process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim()||"https://hoopcheck.online";
const openCommentExports=new Set<string>();
function commentExportRoot(){return guardNativeFileAccess(()=>new Directory(Paths.cache,"hoopcheck-comment-original-exports"));}
function clearInterruptedCommentExports(){
 if(Platform.OS==="web")return;
 try{
  const root=commentExportRoot();
  if(root.exists)for(const child of root.list()){
   if(child instanceof Directory&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(child.name)&&!openCommentExports.has(child.uri))child.delete();
  }
 }catch{/* The explicit save path still checks storage and cleanup. */}
}
export function AccountExportJobs({owner,offline}:{owner:string;offline:boolean}){
 const t=useEntryTheme();
 const [selectedMode,setSelectedMode]=useState<ExportMode|null>(null);
 const selectedModeRef=useRef<ExportMode|null>(null);
 const [job,setJob]=useState<ExportJob|null>(null),[after,setAfter]=useState<number|null>(0),[busy,setBusy]=useState(false),[message,setMessage]=useState("");
 const [media,setMedia]=useState<ExportMediaManifest|null>(null),[transfer,setTransfer]=useState<number|null>(null);
 const [commentOriginals,setCommentOriginals]=useState<{value:CommentOriginals;page:number}|null>(null);
 const current=useRef<AbortController|null>(null),generation=useRef(0),alive=useRef(false),requestId=useRef<string|null>(null),sharing=useRef(false);
 useEffect(()=>{
  alive.current=true;
  clearInterruptedCommentExports();
  const auth=supabase.auth.onAuthStateChange((event,session)=>{
   if(event==="SIGNED_OUT"||session?.user.id!==owner){
    generation.current++;alive.current=false;current.current?.abort();requestId.current=null;selectedModeRef.current=null;setSelectedMode(null);
    setJob(null);setMedia(null);setCommentOriginals(null);setTransfer(null);setAfter(0);setMessage("");setBusy(false);
   }
  });
  const app=AppState.addEventListener("change",state=>{if(state!=="active"&&!sharing.current)current.current?.abort();});
  return()=>{alive.current=false;generation.current++;current.current?.abort();auth.data.subscription.unsubscribe();app.remove();};
 },[owner]);
 async function action(kind:ExportAction,requestedMode:ExportMode=selectedModeRef.current??"standard"){
  if(!alive.current||current.current||offline)return;
  if((requestedMode==="private-chat"&&!privateChatV10)||(selectedModeRef.current!==null&&selectedModeRef.current!==requestedMode)||(selectedModeRef.current===null&&kind!=="request"))return;
  const id=job?.id??requestId.current??Crypto.randomUUID();
  const cursor=kind==="download"?after:0;
  if(cursor===null)return;
  selectedModeRef.current=requestedMode;setSelectedMode(requestedMode);requestId.current=id;
  const rev=generation.current,c=new AbortController();current.current=c;setBusy(true);setMessage("");
  const timer=setTimeout(()=>c.abort(),30000);
  const active=()=>alive.current&&generation.current===rev&&current.current===c&&!c.signal.aborted;
  let file:File|null=null;
  try{
   const session=await readWithDeadline(()=>supabase.auth.getSession());
   if(session.error||session.data.session?.user.id!==owner||!active())throw Error("Account changed.");
   const token=session.data.session.access_token;
   const verify=async()=>{
    const identity=await readWithDeadline(()=>supabase.auth.getUser(token));
    const latest=await readWithDeadline(()=>supabase.auth.getSession());
    if(identity.error||identity.data.user?.id!==owner||latest.error||latest.data.session?.user.id!==owner||latest.data.session.access_token!==token||!active())throw Error("Account changed.");
   };
   await verify();
   const result=await requestDurableExport(origin,token,kind,id,cursor,c.signal,firstPartyJsonFetch,requestedMode==="standard"&&commentMediaV9,requestedMode==="private-chat");
   await verify();
   if(job&&(result.value.id!==job.id||result.value.scope!==job.scope))throw Error("Export scope changed.");
   if(result.kind==="page"){
    if(Platform.OS==="web"||!await Sharing.isAvailableAsync())throw Error("Private sharing unavailable.");
    await verify();
    if(Date.parse(result.value.expires_at)<=Date.now())throw Error("Export expired.");
    file=guardNativeFileAccess(()=>new File(Paths.cache,"hoopcheck-export-"+Crypto.randomUUID()+".json"));
    file.create({overwrite:false});
    file.write(JSON.stringify(result.value));
    // The user explicitly requested this page. Only a verified active owner
    // may hand the temporary file to the OS share sheet.
    await verify();
    if(Date.parse(result.value.expires_at)<=Date.now())throw Error("Export expired.");
    sharing.current=true;clearTimeout(timer);
    const exportUri=file.uri;await guardNativeExternalAction(()=>Sharing.shareAsync(exportUri,{mimeType:"application/json",UTI:"public.json",dialogTitle:"Save or share your HoopCheck export page"}));
    if(active()){
     setAfter(result.value.next_after);
     setMessage(result.value.next_after===null?"Final page opened for saving. This is not complete privacy fulfillment.":"Page opened for saving. Continue to the next page.");
    }
   }else{
    setJob(result.value);requestId.current=result.value.id;
    if(result.value.state!=="ready"){setMedia(null);setCommentOriginals(null);}
    if(kind==="cancel")setAfter(0);
    setMessage(kind==="request"?"Export job located. Refresh its status.":"Export status updated.");
   }
  }catch{if(active())setMessage("Export action could not be confirmed. Refresh or retry the same job.");}
  finally{
   sharing.current=false;clearTimeout(timer);
   if(file){try{if(file.exists)file.delete();}catch{if(active())setMessage("Temporary export cleanup could not be confirmed. Do not share this device.");}}
   if(current.current===c){current.current=null;if(alive.current&&generation.current===rev)setBusy(false);}
  }
 }
 async function mediaAction(item?:ExportMediaItem,next=false){
  if(!mediaEnabled||!alive.current||current.current||offline||job?.scope===PRIVATE_CHAT_EXPORT_SCOPE||job?.state!=="ready"||!job.expires_at||Date.parse(job.expires_at)<=Date.now())return;
  const id=job.id,expiry=job.expires_at,rev=generation.current,c=new AbortController();current.current=c;setBusy(true);setMessage("");
  const timer=setTimeout(()=>c.abort(),900000);
  const active=()=>alive.current&&generation.current===rev&&current.current===c&&!c.signal.aborted;
  let file:File|null=null;
  try{
   const session=await readWithDeadline(()=>supabase.auth.getSession());
   if(session.error||session.data.session?.user.id!==owner||!active())throw Error("Account changed.");
   const token=session.data.session.access_token;
   const verify=async()=>{const identity=await readWithDeadline(()=>supabase.auth.getUser(token)),latest=await readWithDeadline(()=>supabase.auth.getSession());if(identity.error||identity.data.user?.id!==owner||latest.error||latest.data.session?.user.id!==owner||latest.data.session.access_token!==token||!active()||Date.parse(expiry)<=Date.now())throw Error("Account changed.");};
   await verify();
   if(item){
    if(Platform.OS==="web"||!await Sharing.isAvailableAsync())throw Error("Private sharing unavailable.");
    await verify();file=guardNativeFileAccess(()=>new File(Paths.cache,"hoopcheck-original-"+Crypto.randomUUID()+".bin"));file.create({overwrite:false});
    const handle=file.open();setTransfer(0);
    try{
     await downloadExportMediaToSink(origin,token,id,item,c.signal,bytes=>{handle.writeBytes(bytes);},verify,(done,total)=>setTransfer(Math.floor(done*100/total)),firstPartyExportMediaFetch);
    }finally{handle.close();}
    if(file.size!==item.bytes)throw Error("File size mismatch.");
    await verify();sharing.current=true;clearTimeout(timer);
    const exportUri=file.uri;await guardNativeExternalAction(()=>Sharing.shareAsync(exportUri,{mimeType:"application/octet-stream",dialogTitle:"Save approved original"}));
    if(active())setMessage("Approved original opened for saving.");
   }else{
    const value=await loadExportMedia(origin,token,id,next?media?.next_after??null:null,c.signal,firstPartyExportMediaFetch);
    await verify();setMedia(value);
   }
  }catch{if(active()){setMedia(null);setMessage("Media could not be verified. Refresh to retry.");}}
  finally{sharing.current=false;clearTimeout(timer);if(file){try{if(file.exists)file.delete();}catch{if(active())setMessage("Temporary export cleanup could not be confirmed.");}}if(current.current===c){current.current=null;if(alive.current&&generation.current===rev){setBusy(false);setTransfer(null);}}}
 }
 async function commentOriginalAction(item?:CommentOriginal,next=false){
  if(!commentMediaV9||!alive.current||current.current||offline||Platform.OS==="web"||
    job?.scope!==COMMENT_MEDIA_EXPORT_SCOPE||job.state!=="ready"||!job.expires_at||Date.parse(job.expires_at)<=Date.now())return;
  const page=next?(commentOriginals?.page??0)+1:1, after=next?commentOriginals?.value.next_after??null:null;
  if((next&&(!after||page>4))||(item&&!commentOriginals?.value.items.includes(item)))return;
  const id=job.id,expiry=job.expires_at,rev=generation.current,c=new AbortController();current.current=c;setBusy(true);setMessage("");
  const timeout=setTimeout(()=>c.abort(),30000);
  const active=()=>alive.current&&generation.current===rev&&current.current===c&&!c.signal.aborted;
  let folder:Directory|null=null;
  try {
   const session=await readWithDeadline(()=>supabase.auth.getSession());
   if(session.error||session.data.session?.user.id!==owner||!active())throw Error("Account changed.");
   const token=session.data.session.access_token;
   const verify=async()=>{
    const identity=await readWithDeadline(()=>supabase.auth.getUser(token)),latest=await readWithDeadline(()=>supabase.auth.getSession());
    if(identity.error||identity.data.user?.id!==owner||latest.error||latest.data.session?.user.id!==owner||
       latest.data.session.access_token!==token||!active()||Date.parse(expiry)<=Date.now())throw Error("Account changed.");
   };
   await verify();
   if(item){
    if(!await Sharing.isAvailableAsync())throw Error("Private sharing unavailable.");
    const bytes=await downloadCommentOriginal(origin,token,id,item,c.signal,firstPartyExportMediaFetch);
    await verify();
    const root=commentExportRoot();
    root.create({idempotent:true});
    const temporary=guardNativeFileAccess(()=>new Directory(root,Crypto.randomUUID()));
    temporary.create({overwrite:false});
    folder=temporary;openCommentExports.add(folder.uri);
    const file=guardNativeFileAccess(()=>new File(temporary,commentOriginalFilename(item)));
    file.create({overwrite:false});file.write(bytes);
    if(file.size!==item.bytes)throw Error("File size mismatch.");
    await verify();
    sharing.current=true;clearTimeout(timeout);
    await guardNativeExternalAction(()=>Sharing.shareAsync(file.uri,{mimeType:item.media_type,dialogTitle:"Save approved comment original"}));
    if(active())setMessage("Approved comment original opened for saving. Check where you chose to save it.");
   }else{
    const value=await loadCommentOriginals(origin,token,id,after,c.signal,firstPartyExportMediaFetch);
    await verify();
    if(page===4&&value.next_after!==null)throw Error("Comment originals unavailable.");
    setCommentOriginals({value,page});
   }
  }catch{if(active()){setCommentOriginals(null);setMessage("Comment originals could not be verified. Refresh to retry.");}}
  finally{
   sharing.current=false;clearTimeout(timeout);
   if(folder){try{if(folder.exists)folder.delete();}catch{if(active())setMessage("Temporary comment export cleanup could not be confirmed.");}finally{openCommentExports.delete(folder.uri);}}
   if(current.current===c){current.current=null;if(alive.current&&generation.current===rev)setBusy(false);}
  }
 }
 return <GlassCard style={{gap:10}}>
  <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800",fontSize:18}}>Personal data export</Text>
  <Text style={{color:t.muted}}>Request or resume a copy of selected personal records. This pilot is not complete privacy fulfillment. Saved or shared files may remain outside HoopCheck.</Text>
  {!job?<View style={{gap:8}}>
   {selectedMode!=="private-chat"?<Button disabled={offline||busy} onPress={()=>void action("request","standard")}>Request or resume export</Button>:null}
   {privateChatV10&&selectedMode!=="standard"?<><Text style={{color:t.muted}}>Includes your own private-chat text and attachment details, not original media. Existing exports must be finished or cancelled first.</Text><Button secondary disabled={offline||busy} onPress={()=>void action("request","private-chat")}>{selectedMode==="private-chat"?"Retry private-chat export":"Request or resume private-chat export"}</Button></>:null}
  </View>:<View style={{gap:8}}>
   <Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>Status: {job.state} · {job.row_count} records</Text>
   {selectedMode==="private-chat"?<Text style={{color:t.muted}}>{job.scope===PRIVATE_CHAT_EXPORT_SCOPE?"Private-chat record export":"Existing legacy export; private-chat records are not included."}</Text>:null}
   {job.expires_at?<Text style={{color:t.muted}}>Expires: {new Date(job.expires_at).toLocaleString()}</Text>:null}
   <Button secondary disabled={offline||busy} onPress={()=>void action("status")}>Refresh export status</Button>
   {job.state==="ready"?<>
    <Button disabled={offline||busy||after===null||Platform.OS==="web"} onPress={()=>void action("download")}>Save {after===0?"first":"next"} page</Button>
    <Button secondary disabled={busy} onPress={()=>setAfter(0)}>Restart page download</Button>
   </>:null}
   {mediaEnabled&&job.scope!==PRIVATE_CHAT_EXPORT_SCOPE&&job.state==="ready"?<View style={{gap:8}}>
    <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800"}}>Original media</Text>
    <Text style={{color:t.muted}}>Only individually approved files are available.</Text>
    <Button secondary disabled={offline||busy} onPress={()=>void mediaAction()}>Refresh approved originals</Button>
    {transfer!==null?<><Text accessibilityLiveRegion="polite" style={{color:t.muted}}>Downloading approved original · {transfer}%</Text><Button secondary onPress={()=>current.current?.abort()}>Cancel download</Button></>:null}
    {media?<><Text style={{color:t.muted}}>{media.state==="pending_inventory"?"Inventory not prepared":media.state==="review_required"?"The media inventory exceeded the reviewed limit. Request a privacy review for your media.":media.pending_count+" pending · "+media.denied_count+" not approved"}</Text>
    {media.items.map(item=><Button key={item.id} disabled={offline||busy||Platform.OS==="web"} onPress={()=>void mediaAction(item)}>Save original {item.id.slice(0,8)} ({Math.ceil(item.bytes/1024)} KB)</Button>)}
    {media.next_after?<Button secondary disabled={offline||busy} onPress={()=>void mediaAction(undefined,true)}>Next media page</Button>:null}</>:null}
   </View>:null}
   {commentMediaV9&&job.scope===COMMENT_MEDIA_EXPORT_SCOPE&&job.state==="ready"?<View style={{gap:8}}>
    <Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"800"}}>Approved comment originals</Text>
    <Text style={{color:t.muted}}>Pictures and GIFs from your own approved HoopFeed comments. This is not a complete export.</Text>
    <Button secondary disabled={offline||busy||Platform.OS==="web"} onPress={()=>void commentOriginalAction()}>Find my comment originals</Button>
    {commentOriginals&&commentOriginals.value.items.length===0?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>No approved comment originals in this export.</Text>:null}
    {commentOriginals?.value.items.map(item=><Button key={item.id} disabled={offline||busy||Platform.OS==="web"} onPress={()=>void commentOriginalAction(item)}>Save comment original {item.id.slice(0,8)} ({Math.ceil(item.bytes/1024)} KB)</Button>)}
    {commentOriginals?.value.next_after?<Button secondary disabled={offline||busy||Platform.OS==="web"} onPress={()=>void commentOriginalAction(undefined,true)}>Next comment originals page</Button>:null}
   </View>:null}
   {["queued","ready"].includes(job.state)?<Button secondary disabled={offline||busy} onPress={()=>void action("cancel")}>Cancel export</Button>:<Button secondary disabled={busy} onPress={()=>{setJob(null);setMedia(null);setCommentOriginals(null);setAfter(0);requestId.current=null;selectedModeRef.current=null;setSelectedMode(null);}}>New export</Button>}
  </View>}
  {busy?<Text accessibilityRole="progressbar" style={{color:t.muted}}>Working…</Text>:null}
  {message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{message}</Text>:null}
 </GlassCard>;
}
