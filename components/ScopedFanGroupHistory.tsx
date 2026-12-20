"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import ScopedFanGroupInvitation from "./ScopedFanGroupInvitation";
import {groupCreditCommandsAccepted} from "../lib/hoopgroups/group-credit-command.mjs";
import {scopedFanCommentArgs,scopedFanCommentTarget,scopedFanCommentUrl} from "../lib/social/scoped-fan-comment-link";
import {readExactScopedFanComment,useCommentChecks} from "../apps/mobile/src/native/commentActions";
import ScopedFanGroupVideoView from "./ScopedFanGroupVideoView";
import ScopedFanGroupPhotoView from "./ScopedFanGroupPhotoView";
import ScopedFanGroupComposer from "./ScopedFanGroupComposer";
import ScopedFanGroupPin from "./ScopedFanGroupPin";
import ScopedFanGroupReport from "./ScopedFanGroupReport";
import {supabase} from "../lib/supabase";
import type {GroupMembership} from "../lib/team-hq/scoped-group-membership.mjs";
import {requestScopedHistory,scopedFanCreditsAccepted,type GroupHistoryCursor,type GroupHistoryRow} from "../lib/team-hq/scoped-group-history.mjs";
const historyEnabled=process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_MEMBERSHIP_ACCEPTED==="true"&&process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_HISTORY_ACCEPTED==="true";
const checksEnabled=historyEnabled&&process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_COMMENT_ACTIONS_ACCEPTED==="true";
export default function ScopedFanGroupHistory({membership}:{membership:GroupMembership}){
 if(!historyEnabled||!membership.member)return null;
 return <ScopedFanGroupFeed key={[membership.directory,membership.clubId,membership.groupId,membership.userId].join(":")} membership={membership}/>;
}
function ScopedFanGroupFeed({membership}:{membership:GroupMembership}){
 const {directory,clubId,userId}=membership;
 const [postId,setPostId]=useState<string|undefined>();
 const [rows,setRows]=useState<GroupHistoryRow[]>([]);
 const [cursor,setCursor]=useState<GroupHistoryCursor|null>(null);
 const [loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 const pending=useRef<AbortController|null>(null);
 const autoLoaded=useRef(false);
 const actionScope=checksEnabled?scopedFanCommentArgs(membership):null;
 const checks=useCommentChecks(supabase,"scoped_fan_group",userId,postId,postId?rows.map(row=>row.id):[],Boolean(actionScope&&postId),false,actionScope??undefined);
 const [shareNote,setShareNote]=useState("");
 useEffect(()=>()=>{pending.current?.abort();pending.current=null;autoLoaded.current=false;},[]);
 const [incoming,setIncoming]=useState<{group:string|null;post:string|null;comment:string|null}|null>(null);
 useEffect(()=>{
  const q=new URLSearchParams(window.location.search);
  const read=(key:string)=>q.getAll(key).length===1?q.get(key):null;
  setIncoming({group:read("fanGroup"),post:read("fanPost"),comment:read("fanComment")});
 },[]);
 const requestedGroup=incoming?.group,requestedPost=incoming?.post,requestedComment=incoming?.comment;
 useEffect(()=>{
  const target=scopedFanCommentTarget(requestedGroup,requestedPost,requestedComment);
  if(!checksEnabled||!membership.member||!target)return;
  if(target.group!==membership.groupId.toLowerCase()){setShareNote("This shared comment is unavailable.");return;}
  const c=new AbortController();pending.current?.abort();pending.current=c;
  setPostId(target.post);setRows([]);setLoaded(false);setCursor(null);setError(false);setBusy(true);setShareNote("");
  void readExactScopedFanComment(supabase,userId,{p_directory:directory,p_club:clubId,p_group:membership.groupId},target.post,target.comment,c.signal).then(row=>{
   if(c.signal.aborted||pending.current!==c)return;
   if(row){setRows([row]);setLoaded(true);}else setShareNote("This shared comment is unavailable.");
  }).finally(()=>{if(pending.current===c){pending.current=null;setBusy(false);}});
  return ()=>{c.abort();if(pending.current===c)pending.current=null;};
 },[clubId,directory,membership.groupId,membership.member,userId,requestedGroup,requestedPost,requestedComment]);
 const load=useCallback(async (parent:string|undefined,next:GroupHistoryCursor|null)=>{
  pending.current?.abort();const c=new AbortController();pending.current=c;
  setPostId(parent);setRows([]);setCursor(null);setLoaded(false);setError(false);setBusy(true);setShareNote("");
  try{
   const page=await requestScopedHistory({enabled:historyEnabled,creditsEnabled:scopedFanCreditsAccepted,scope:{directory,clubId},userId,membership,kind:parent?"comments":"posts",postId:parent,cursor:next,signal:c.signal,getSession:async()=>{const {data,error}=await supabase.auth.getSession();return !error&&data.session?{userId:data.session.user.id,token:data.session.access_token}:null;},rpc:(name,args,token,signal)=>supabase.rpc(name,args).setHeader("Authorization","Bearer "+token).abortSignal(signal)});
   if(pending.current===c&&!c.signal.aborted){setRows(page.rows);setCursor(page.nextCursor);setLoaded(true);}
  }catch{if(pending.current===c&&!c.signal.aborted)setError(true);}
  finally{if(pending.current===c){pending.current=null;setBusy(false);}}
 },[directory,clubId,userId,membership]);
 useEffect(()=>{
  if(autoLoaded.current||incoming===null||requestedGroup||requestedPost||requestedComment)return;
  autoLoaded.current=true;
  void load(undefined,null);
 },[load,incoming,requestedGroup,requestedPost,requestedComment]);

 return <section aria-label="Fan group conversation history"><h3>{postId?"Comments":"Fan Group feed"}</h3>
 <div className="hc-fan-group-actions"><button type="button" className="btn" disabled={busy} onClick={()=>void load(postId,null)}>{loaded?"Refresh":postId?"Load comments":"Load posts"}</button>{postId&&<button type="button" className="btn" onClick={()=>void load(undefined,null)}>Back to posts</button>}</div>
 <p role="status">{busy?"Loading…":error?"History could not be confirmed. Retry.":loaded&&rows.length===0?(postId?"No comments yet.":"No approved group posts on this page."):""}</p>
 {loaded&&!postId&&<ScopedFanGroupPin key={membership.groupId+":"+membership.userId+":"+(cursor?.id??"first")} membership={membership} onComments={id=>void load(id,null)}/>}
 {loaded&&<ScopedFanGroupComposer key={postId??"posts"} membership={membership} postId={postId}/>}
 {shareNote?<p role="status">{shareNote}</p>:null}
 {rows.map(row=><article key={row.id}><p>{row.authorId===userId?"You":"Member"} · <time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleString()}</time></p><p style={{whiteSpace:"pre-wrap",overflowWrap:"anywhere"}}>{row.body}</p>{!postId&&<>
  {groupCreditCommandsAccepted&&row.authorId!==userId&&<ScopedFanGroupInvitation owner={userId} view={{directory,clubId,groupId:membership.groupId,postId:row.id}}/>}
  {scopedFanCreditsAccepted&&row.credits&&<div aria-label="Fan Group credits">{row.credits.collaborator&&<p>With @{row.credits.collaborator}</p>}{row.credits.mentions.length>0&&<p>Tagged: {row.credits.mentions.map(handle=>"@"+handle).join(", ")}</p>}</div>}
  {row.mediaKind === "video" && <ScopedFanGroupVideoView directory={directory} clubId={clubId} userId={userId} groupId={membership.groupId} submissionId={row.id} mode="member"/>}
  {(row.mediaKind === "photo" || row.mediaKind === undefined) && <ScopedFanGroupPhotoView directory={directory} clubId={clubId} userId={userId} groupId={membership.groupId} submissionId={row.id} mode="member"/>}
 </>}{postId&&checks.rows[row.id]?<div className="hc-fan-group-actions">
    <button type="button" className="btn" aria-pressed={checks.rows[row.id].checked} disabled={Boolean(checks.pending[row.id])} onClick={()=>void checks.toggle(row.id)}>{checks.rows[row.id].checked?"Remove Check":"Check"} · {checks.rows[row.id].total}</button>
    <button type="button" className="btn" onClick={()=>{const url=scopedFanCommentUrl(membership,postId,row.id);if(!url)return;if(navigator.share)void navigator.share({url}).catch(e=>{if(e?.name!=="AbortError")setShareNote("Could not share this comment.");});else if(navigator.clipboard)void navigator.clipboard.writeText(url).then(()=>setShareNote("Comment link copied.")).catch(()=>setShareNote("Could not share this comment."));else setShareNote("Sharing is unavailable.");}}>Share comment</button>
   </div>:null}{checks.failure===row.id?<p role="alert">Could not update this Check.</p>:null}<ScopedFanGroupReport key={membership.userId+":"+membership.groupId+":"+(postId??"posts")+":"+row.id} membership={membership} postId={postId??row.id} commentId={postId?row.id:undefined} authorId={row.authorId}/>{!postId&&<button type="button" className="btn" disabled={busy} onClick={()=>void load(row.id,null)}>View comments</button>}</article>)}
 {cursor&&<button type="button" className="btn" disabled={busy} onClick={()=>void load(postId,cursor)}>Next page</button>}</section>;
}
