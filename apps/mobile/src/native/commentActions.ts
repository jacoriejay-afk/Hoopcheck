import type {SupabaseClient} from "@supabase/supabase-js";
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from "react";
import {withFeedMutationDeadline} from "./feedClient";
export const commentIdPattern=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export function feedCommentUrl(post:string,comment:string) {
 if(!commentIdPattern.test(post)||!commentIdPattern.test(comment)) return null;
 return "https://hoopcheck.online/feed?comments=1&focus=1&post="+post.toLowerCase()+"&comment="+comment.toLowerCase()+"#post-"+post.toLowerCase();
}
export type CommentCheck={comment_id:string;total:number;checked:boolean};
type Namespace="hoopfeed"|"hoopgroups"|"clubgroup"|"scoped_fan_group";
type ScopedArgs={p_directory:"men"|"women";p_club:string;p_group:string};
function parse(value:unknown,ids:Set<string>):CommentCheck[] {
 if(!Array.isArray(value)||value.length>ids.size) throw Error("Invalid comment state");
 const seen=new Set<string>();
 return value.map(row=>{
  if(!row||!ids.has(row.comment_id)||seen.has(row.comment_id)||typeof row.checked!=="boolean"||!Number.isSafeInteger(row.total)||row.total<0||(row.checked&&row.total===0)) throw Error("Invalid comment state");
  seen.add(row.comment_id);return {comment_id:row.comment_id,total:row.total,checked:row.checked};
 });
}
const EMPTY:Record<string,CommentCheck>={};
export function useCommentChecks(client:SupabaseClient,ns:Namespace,owner:string|undefined,post:string|undefined,ids:readonly string[],active:boolean,lazy=false,scope?:ScopedArgs,currentGrant?:()=>boolean) {
 const scopeKey=scope&&["men","women"].includes(scope.p_directory)&&commentIdPattern.test(scope.p_club)&&commentIdPattern.test(scope.p_group)?JSON.stringify(scope):"";
 const key=active&&owner&&post&&(ns!=="scoped_fan_group"||scopeKey)?JSON.stringify([owner,post,[...new Set(ids)].filter(id=>commentIdPattern.test(id)).sort(),ns,scopeKey]):"";
 const latest=useRef("");
 const pendingReads=useRef(new Set<string>());
 const [state,setState]=useState<{key:string;rows:Record<string,CommentCheck>}>({key:"",rows:EMPTY});
 const [pending,setPending]=useState<Record<string,boolean>>({});
 const [failure,setFailure]=useState("");
 useLayoutEffect(()=>{ latest.current=key; return ()=>{latest.current="";}; },[key]);
 const call=useCallback(async (name:string,args:Record<string,unknown>,wanted:Set<string>,signal:AbortSignal)=>{
  const before=await client.auth.getSession(), current=before.data.session;
  if(before.error||!current||current.user.id!==owner||latest.current!==key||signal.aborted||currentGrant?.()===false)throw Error("Account changed");
  const result=await client.rpc(name,{...args,...(ns==="scoped_fan_group"?JSON.parse(scopeKey):{})}).setHeader("Authorization","Bearer "+current.access_token).abortSignal(signal);
  const after=await client.auth.getSession();
  if(result.error||after.error||after.data.session?.user.id!==owner||after.data.session?.access_token!==current.access_token||latest.current!==key||signal.aborted||currentGrant?.()===false)throw Error("Comment action unconfirmed");
  return parse(result.data,wanted);
 },[client,key,owner,ns,scopeKey,currentGrant]);
 useEffect(()=>{
  setPending({});setFailure("");
  if(!key||!post||lazy) return;
  const controller=new AbortController(),list=JSON.parse(key)[2] as string[];
  const timeout=setTimeout(()=>controller.abort(),12000);
  void (async()=>{
   const rows:Record<string,CommentCheck>={};
   for(let i=0;i<list.length;i+=50){
    const chunk=list.slice(i,i+50);
    for(const row of await call(ns+"_comment_check_state",{p_post:post,p_comment_ids:chunk},new Set(chunk),controller.signal))rows[row.comment_id]=row;
   }
   if(!controller.signal.aborted&&latest.current===key&&currentGrant?.()!==false)setState({key,rows});
  })().catch(()=>{if(latest.current===key&&!controller.signal.aborted&&currentGrant?.()!==false)setState({key,rows:EMPTY});}).finally(()=>clearTimeout(timeout));
  return ()=>{clearTimeout(timeout);controller.abort();};
 },[key,post,ns,call,lazy,currentGrant]);
 async function toggle(comment:string){
  const row=state.key===key?state.rows[comment]:undefined;
  const lock=key+":"+comment;
  if((!row&&!lazy)||!ids.includes(comment)||!post||!key||latest.current!==key||pendingReads.current.has(lock)||currentGrant?.()===false)return;
  pendingReads.current.add(lock);setPending(v=>({...v,[comment]:true}));setFailure("");
  // Optimistic paint when the current state is already known: flip the row in
  // the tap's own frame, then let the receipt confirm or the catch roll back.
  // The lazy path (state not loaded yet) still reads first — there is no
  // honest prior state to flip from.
  if(row&&latest.current===key)setState(v=>({key,rows:{...(v.key===key?v.rows:EMPTY),[comment]:{comment_id:comment,checked:!row.checked,total:Math.max(0,row.total+(row.checked?-1:1))}}}));
  try{
   const next=await withFeedMutationDeadline(async signal=>{
    const ids=new Set([comment]);
    const prior=row??(await call(ns+"_comment_check_state",{p_post:post,p_comment_ids:[comment]},ids,signal))[0];
    if(!prior)throw Error("Comment unavailable");
    const receipt=await call(ns+"_set_comment_check",{p_post:post,p_comment:comment,p_checked:!prior.checked},ids,signal);
    if(receipt.length!==1||receipt[0].checked===prior.checked)throw Error("Unconfirmed");
    return receipt[0];
   },12000);
   if(latest.current===key&&currentGrant?.()!==false)setState(v=>({key,rows:{...(v.key===key?v.rows:EMPTY),[comment]:next}}));
  } catch {if(latest.current===key&&currentGrant?.()!==false){if(row)setState(v=>({key,rows:{...(v.key===key?v.rows:EMPTY),[comment]:row}}));setFailure(comment);}}
  finally {pendingReads.current.delete(lock);if(latest.current===key)setPending(v=>({...v,[comment]:false}));}
 }
 return {rows:state.key===key?state.rows:EMPTY,pending,failure,toggle};
}

export async function readExactFeedComment(client:SupabaseClient,owner:string,post:string,comment:string) {
 if(![post,comment,owner].every(id=>commentIdPattern.test(id)))return null;
 return withFeedMutationDeadline(async signal=>{
  const {data:{session},error}=await client.auth.getSession();
  if(error||session?.user.id!==owner||signal.aborted)return null;
  const {data,error:responseError}=await client.rpc("hoopfeed_exact_comment",{p_post:post,p_comment:comment}).setHeader("Authorization","Bearer "+session.access_token).abortSignal(signal);
  const current=await client.auth.getSession();
  if(signal.aborted||responseError||current.error||current.data.session?.user.id!==owner||current.data.session.access_token!==session.access_token||!Array.isArray(data)||data.length!==1)return null;
  const row=data[0];
  if(!row||row.id!==comment||!commentIdPattern.test(row.author_id)||typeof row.body!=="string"||typeof row.created_at!=="string"||(row.parent_id!==null&&!commentIdPattern.test(row.parent_id)))return null;
  return {id:row.id as string,author_id:row.author_id as string,parent_id:row.parent_id as string|null,body:row.body as string,created_at:row.created_at as string,profiles:null};
 },12000).catch(()=>null);
}

export function groupCommentUrl(channel:string,parent:string,comment:string) {
 if(![channel,parent,comment].every(id=>commentIdPattern.test(id)))return null;
 return "https://hoopcheck.online/hoopgroups?channel="+channel.toLowerCase()+"&parent="+parent.toLowerCase()+"&comment="+comment.toLowerCase();
}
export async function readExactGroupComment(client:SupabaseClient,channel:string,parent:string,comment:string,header:string,signal:AbortSignal) {
 if(![channel,parent,comment].every(id=>commentIdPattern.test(id))||signal.aborted)return null;
 const {data,error}=await client.rpc("hoopgroups_exact_comment",{p_post:parent,p_comment:comment}).setHeader("Authorization",header).abortSignal(signal);
 if(signal.aborted||error||!Array.isArray(data)||data.length!==1)return null;
 const row=data[0];
 if(!row||row.id!==comment||row.channel_id!==channel||row.reply_to_id!==parent||!commentIdPattern.test(row.author_id)||typeof row.body!=="string"||typeof row.created_at!=="string")return null;
 return {id:comment,author_id:row.author_id as string,body:row.body as string,created_at:row.created_at as string,reply_to_id:parent,was_reply:true,moderation_status:"approved"};
}

export async function readExactScopedFanComment(client:SupabaseClient,owner:string,scope:ScopedArgs,post:string,comment:string,signal:AbortSignal) {
 return withFeedMutationDeadline(async deadline=>{
  if(!["men","women"].includes(scope.p_directory)||![owner,scope.p_club,scope.p_group,post,comment].every(x=>commentIdPattern.test(x))||signal.aborted||deadline.aborted)return null;
  const {data:{session},error}=await client.auth.getSession();
  if(error||session?.user.id!==owner||signal.aborted||deadline.aborted)return null;
  const {data,error:rpcError}=await client.rpc("scoped_fan_group_exact_comment",{...scope,p_post:post,p_comment:comment}).setHeader("Authorization","Bearer "+session.access_token).abortSignal(deadline);
  const current=await client.auth.getSession();
  if(signal.aborted||deadline.aborted||rpcError||current.error||current.data.session?.user.id!==owner||current.data.session?.access_token!==session.access_token||!Array.isArray(data)||data.length!==1)return null;
  const row=data[0];
  if(!row||row.id!==comment||row.post_id!==post||row.group_id!==scope.p_group||!commentIdPattern.test(row.author_id)||typeof row.body!=="string"||typeof row.created_at!=="string"||!Number.isFinite(Date.parse(row.created_at)))return null;
  return {id:comment,authorId:row.author_id as string,body:row.body as string,createdAt:row.created_at as string};
 },12000).catch(()=>null);
}
