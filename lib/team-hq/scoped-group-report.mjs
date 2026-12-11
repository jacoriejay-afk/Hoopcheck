import {validScopedMembershipReceipt} from "./scoped-group-membership.mjs";
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const same=(a,b)=>uuid(a)&&uuid(b)&&a.toLowerCase()===b.toLowerCase();
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const sessionOk=(v,id)=>same(v?.userId,id)&&typeof v?.token==="string"&&v.token.length>0&&v.token.length<=8192&&!/\s/.test(v.token);
export const reportReasons=Object.freeze(["spam","harassment","unsafe_content","other"]);
export async function requestScopedReport({enabled,membership,postId,commentId=null,reason,getSession,rpc,signal}){
 if(enabled!==true||!membership||!["men","women"].includes(membership.directory)||!validScopedMembershipReceipt(membership,membership,membership.userId)||!membership.member||!uuid(postId)||(commentId!==null&&!uuid(commentId))||!reportReasons.includes(reason)||signal?.aborted)throw Error("Report unavailable");
 const {directory,clubId,groupId,userId}=membership;
 const controller=new AbortController(),stop=()=>controller.abort();signal?.addEventListener("abort",stop,{once:true});if(signal?.aborted)stop();const timeout=setTimeout(stop,15000);let abort;
 try{
  const cancelled=new Promise((_,reject)=>{abort=()=>reject(Error("Report not confirmed"));controller.signal.addEventListener("abort",abort,{once:true});if(controller.signal.aborted)abort();});
  const run=async()=>{
   const before=await getSession();if(controller.signal.aborted||!sessionOk(before,userId))throw Error("Session changed");
   const result=await rpc(commentId?"fan_group_scoped_report_comment":"fan_group_scoped_report_post",{p_directory:directory,p_club:clubId,p_group:groupId,p_post:postId,...(commentId?{p_comment:commentId}:{}),p_reason:reason},before.token,controller.signal);
   const after=await getSession(),v=result?.data;
   if(controller.signal.aborted||!sessionOk(after,userId)||result?.error||!exact(v,["directory","clubId","groupId","userId","postId","reportId","status",...(commentId?["commentId"]:[])])||v.directory!==directory||!same(v.clubId,clubId)||!same(v.groupId,groupId)||!same(v.userId,userId)||!same(v.postId,postId)||!uuid(v.reportId)||v.status!=="recorded"||(commentId&&!same(v.commentId,commentId)))throw Error("Report not confirmed");
   return v;
  };
  return await Promise.race([cancelled,run()]);
 }finally{clearTimeout(timeout);if(abort)controller.signal.removeEventListener("abort",abort);signal?.removeEventListener("abort",stop);}
}
