import {validScopedMembershipReceipt} from "./scoped-group-membership.mjs";
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const same=(a,b)=>uuid(a)&&uuid(b)&&a.toLowerCase()===b.toLowerCase();
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const sessionOk=(v,id)=>same(v?.userId,id)&&typeof v?.token==="string"&&v.token.length>0&&v.token.length<=8192&&!/\s/.test(v.token);
const kinds=["approved_for_publication","rejected","publication_recorded","removed","reply"];
const validEvent=v=>exact(v,["submissionId","kind","createdAt","read"])&&uuid(v.submissionId)&&kinds.includes(v.kind)&&typeof v.createdAt==="string"&&Number.isFinite(Date.parse(v.createdAt))&&typeof v.read==="boolean";
export async function requestScopedInbox({enabled,membership,operation,getSession,rpc,signal}){
 const list=operation?.action==="list"&&exact(operation,["action"]);
 const mark=operation?.action==="mark"&&exact(operation,["action","submissionId","kind"])&&uuid(operation.submissionId)&&kinds.includes(operation.kind);
 if(enabled!==true||!membership||!validScopedMembershipReceipt(membership,membership,membership.userId)||!membership.member||(!list&&!mark)||signal?.aborted)throw Error("Inbox unavailable");
 const {directory,clubId,groupId,userId}=membership;
 const controller=new AbortController(),stop=()=>controller.abort();signal?.addEventListener("abort",stop,{once:true});if(signal?.aborted)stop();const timeout=setTimeout(stop,15000);let abort;
 try{
  const cancelled=new Promise((_,reject)=>{abort=()=>reject(Error("Inbox not confirmed"));controller.signal.addEventListener("abort",abort,{once:true});if(controller.signal.aborted)abort();});
  const run=async()=>{
   const before=await getSession();if(controller.signal.aborted||!sessionOk(before,userId))throw Error("Session changed");
   const result=await rpc(list?"fan_group_scoped_inbox":"fan_group_scoped_mark_inbox_read",{p_directory:directory,p_club:clubId,p_group:groupId,...(list?{p_limit:50}:{p_submission:operation.submissionId,p_kind:operation.kind})},before.token,controller.signal);
   const after=await getSession(),v=result?.data;
   if(controller.signal.aborted||!sessionOk(after,userId)||result?.error||!exact(v,["directory","clubId","groupId","userId",...(list?["events"]:["submissionId","kind","read"])])||v.directory!==directory||!same(v.clubId,clubId)||!same(v.groupId,groupId)||!same(v.userId,userId))throw Error("Inbox not confirmed");
   if(list){if(!Array.isArray(v.events)||v.events.length>50||!v.events.every(validEvent)||new Set(v.events.map(e=>e.submissionId.toLowerCase()+":"+e.kind)).size!==v.events.length)throw Error("Invalid inbox");}
   else if(!same(v.submissionId,operation.submissionId)||v.kind!==operation.kind||v.read!==true)throw Error("Read state not confirmed");
   return v;
  };
  return await Promise.race([cancelled,run()]);
 }finally{clearTimeout(timeout);if(abort)controller.signal.removeEventListener("abort",abort);signal?.removeEventListener("abort",stop);}
}
