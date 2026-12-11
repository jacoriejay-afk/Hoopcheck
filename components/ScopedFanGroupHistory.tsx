"use client";
import {useEffect,useRef,useState} from "react";
import ScopedFanGroupVideoView from "./ScopedFanGroupVideoView";
import ScopedFanGroupPhotoView from "./ScopedFanGroupPhotoView";
import ScopedFanGroupComposer from "./ScopedFanGroupComposer";
import ScopedFanGroupPin from "./ScopedFanGroupPin";
import ScopedFanGroupReport from "./ScopedFanGroupReport";
import {supabase} from "../lib/supabase";
import type {GroupMembership} from "../lib/team-hq/scoped-group-membership.mjs";
import {requestScopedHistory,type GroupHistoryCursor,type GroupHistoryRow} from "../lib/team-hq/scoped-group-history.mjs";
const historyEnabled=process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_HISTORY_ACCEPTED==="true";
export default function ScopedFanGroupHistory({membership}:{membership:GroupMembership}){
 const {directory,clubId,userId}=membership;
 const [postId,setPostId]=useState<string|undefined>();
 const [rows,setRows]=useState<GroupHistoryRow[]>([]);
 const [cursor,setCursor]=useState<GroupHistoryCursor|null>(null);
 const [loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const pending=useRef<AbortController|null>(null);
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
 async function load(parent:string|undefined,next:GroupHistoryCursor|null){
  pending.current?.abort();const c=new AbortController();pending.current=c;
  setPostId(parent);setRows([]);setCursor(null);setLoaded(false);setError(false);setBusy(true);
  try{
   const page=await requestScopedHistory({enabled:historyEnabled,scope:{directory,clubId},userId,membership,kind:parent?"comments":"posts",postId:parent,cursor:next,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},rpc:(name,args,token,signal)=>supabase.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(signal)});
   if(pending.current===c&&!c.signal.aborted){setRows(page.rows);setCursor(page.nextCursor);setLoaded(true);}
  }catch{if(pending.current===c&&!c.signal.aborted)setError(true);}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 }
 if(!historyEnabled||!membership.member)return null;

 return <section aria-label="Fan group conversation history"><h3>{postId?"Comments":"Group conversation"}</h3>
 <div className="hc-fan-group-actions"><button type="button" className="btn" disabled={busy} onClick={()=>void load(postId,null)}>{loaded?"Refresh":postId?"Load comments":"Load posts"}</button>{postId&&<button type="button" className="btn" onClick={()=>void load(undefined,null)}>Back to posts</button>}</div>
 <p role="status">{busy?"Loading…":error?"History could not be confirmed. Retry.":loaded&&rows.length===0?"No text messages on this page.":""}</p>
 {loaded&&!postId&&<ScopedFanGroupPin key={membership.groupId+":"+membership.userId+":"+(cursor?.id??"first")} membership={membership} onComments={id=>void load(id,null)}/>}
 {loaded&&<ScopedFanGroupComposer key={postId??"posts"} membership={membership} postId={postId}/>}
 {rows.map(row=><article key={row.id}><p>{row.authorId===userId?"You":"Member"} · <time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleString()}</time></p><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{row.body}</p>{!postId&&<>
  {row.mediaKind === "video" && <ScopedFanGroupVideoView directory={directory} clubId={clubId} userId={userId} groupId={membership.groupId} submissionId={row.id} mode="member"/>}
  {(row.mediaKind === "photo" || row.mediaKind === undefined) && <ScopedFanGroupPhotoView directory={directory} clubId={clubId} userId={userId} groupId={membership.groupId} submissionId={row.id} mode="member"/>}
 </>}<ScopedFanGroupReport key={membership.userId+":"+membership.groupId+":"+(postId??"posts")+":"+row.id} membership={membership} postId={postId??row.id} commentId={postId?row.id:undefined} authorId={row.authorId}/>{!postId&&<button type="button" className="btn" disabled={busy} onClick={()=>void load(row.id,null)}>View comments</button>}</article>)}
 {cursor&&<button type="button" className="btn" disabled={busy} onClick={()=>void load(postId,cursor)}>Next page</button>}</section>;
}
