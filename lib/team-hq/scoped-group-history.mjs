import {sameAuthSessionToken} from "../auth/mfa-core.ts";
import {validScopedMembershipReceipt} from "./scoped-group-membership.mjs";
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const same=(a,b)=>uuid(a)&&uuid(b)&&a.toLowerCase()===b.toLowerCase();
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const sessionOk=(v,id)=>same(v?.userId,id)&&typeof v?.token==="string"&&v.token.length>0&&v.token.length<=8192&&!/\s/.test(v.token);
// Preserve the exact PostgreSQL microsecond cursor; never round through Date.
const stamp=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
// Compare the same (timestamptz, uuid) tuple as PostgreSQL, retaining all
// six fractional digits and normalizing timezone offsets for comparisons.
function compareCursor(a,b){
 const parts=v=>{const m=/^(.*?)(?:\.(\d{1,6}))?(Z|[+-]\d{2}:\d{2})$/.exec(v);return [Date.parse(m[1]+m[3]),Number((m[2]??"").padEnd(6,"0"))];};
 const [as,af]=parts(a.createdAt),[bs,bf]=parts(b.createdAt);
 if(as!==bs)return as<bs?-1:1;
 if(af!==bf)return af<bf?-1:1;
 const ai=a.id.toLowerCase(),bi=b.id.toLowerCase();
 return ai===bi?0:ai<bi?-1:1;
}
const cursorOk=c=>c===null||(exact(c,["createdAt","id"])&&stamp(c.createdAt)&&uuid(c.id));
const rowFields=["id","authorId","body","createdAt"];
const mediaKinds=[null,"photo","video","video_pending"];
const handle=value=>typeof value==="string"&&/^[a-z0-9_]{3,30}$/.test(value);
const creditOk=value=>exact(value,["mentions","collaborator"])&&Array.isArray(value.mentions)&&
 value.mentions.length<=8&&value.mentions.every(handle)&&new Set(value.mentions).size===value.mentions.length&&
 (value.collaborator===null||handle(value.collaborator));
function rowOk(row,allowCredits){
 const hasMedia=Object.hasOwn(row??{},"mediaKind"), hasCredits=Object.hasOwn(row??{},"credits");
 if(hasCredits&&(!allowCredits||!creditOk(row.credits)))return false;
 return exact(row,[...rowFields,...(hasMedia?["mediaKind"]:[]),...(hasCredits?["credits"]:[])])&&
  (!hasMedia||mediaKinds.includes(row.mediaKind))&&uuid(row.id)&&uuid(row.authorId)&&
  typeof row.body==="string"&&row.body.length<=20000&&stamp(row.createdAt);
}
// Build hold. The scoped backend receipt, erasure inventory and physical
// signed acceptance are independent. Neither client enables this in #1555.
export const scopedFanCreditsAccepted=false;
export async function requestScopedHistory({enabled,scope,userId,membership,kind,postId,cursor=null,limit=20,getSession,rpc,signal,creditsEnabled=false}){
 const comments=kind==="comments", allowCredits=creditsEnabled===true&&!comments;
 if(enabled!==true||!scope||!["men","women"].includes(scope.directory)||!uuid(scope.clubId)||!uuid(userId)||!validScopedMembershipReceipt(membership,scope,userId)||membership.member!==true||!["posts","comments"].includes(kind)||(comments?!uuid(postId):postId!==undefined)||!cursorOk(cursor)||!Number.isInteger(limit)||limit<1||limit>50||signal?.aborted)throw Error("Group history unavailable");
 const groupId=membership.groupId,controller=new AbortController(),stop=()=>controller.abort();
 signal?.addEventListener("abort",stop,{once:true});if(signal?.aborted)stop();
 const timeout=setTimeout(stop,15000);let abort;
 try{
  const cancelled=new Promise((_,reject)=>{abort=()=>reject(Error("Group history cancelled"));controller.signal.addEventListener("abort",abort,{once:true});if(controller.signal.aborted)abort();});
  const run=async()=>{
   const before=await getSession();
   if(controller.signal.aborted||!sessionOk(before,userId))throw Error("Group history session changed");
   const args={p_directory:scope.directory,p_club:scope.clubId,p_group:groupId,p_limit:limit,...(comments?{p_post:postId,p_after_at:cursor?.createdAt??null,p_after_id:cursor?.id??null}:{p_before_at:cursor?.createdAt??null,p_before_id:cursor?.id??null})};
   const result=await rpc(comments?"fan_group_scoped_history_comments":"fan_group_scoped_history_posts",args,before.token,controller.signal);
   const after=await getSession(),data=result?.data;
   if(controller.signal.aborted||!sessionOk(after,userId)||!sameAuthSessionToken(before.token,after.token)||result?.error||!exact(data,["directory","clubId","groupId","userId",...(comments?["postId","comments"]:["posts"])])||data.directory!==scope.directory||!same(data.clubId,scope.clubId)||!same(data.groupId,groupId)||!same(data.userId,userId)||(comments&&!same(data.postId,postId)))throw Error("Group history not confirmed");
   const rows=data[kind];
   if(!Array.isArray(rows)||rows.length>limit||!rows.every(row=>rowOk(row,allowCredits))||new Set(rows.map(r=>r.id.toLowerCase())).size!==rows.length||(cursor&&rows.some(r=>same(r.id,cursor.id))))throw Error("Invalid history page");
   let previous=cursor;
   for(const row of rows){
    if(previous&&(comments?compareCursor(row,previous)<=0:compareCursor(row,previous)>=0))throw Error("Invalid history page order");
    previous=row;
   }
   const last=rows[rows.length-1];
   return {rows,nextCursor:rows.length===limit?{createdAt:last.createdAt,id:last.id}:null};
  };
  return await Promise.race([cancelled,run()]);
 }finally{clearTimeout(timeout);if(abort)controller.signal.removeEventListener("abort",abort);signal?.removeEventListener("abort",stop);}
}
