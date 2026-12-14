import {validScopedMembershipReceipt} from "./scoped-group-membership.mjs";
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const same=(a,b)=>uuid(a)&&uuid(b)&&a.toLowerCase()===b.toLowerCase();
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const sessionOk=(v,id)=>same(v?.userId,id)&&typeof v?.token==="string"&&v.token.length>0&&v.token.length<=8192&&!/\s/.test(v.token);
export function validSubmissionText(v){return typeof v==="string"&&v.length<=2000&&v.trim().length>0&&!/[\u0000-\u001f\u007f-\u009f]/.test(v);}
export async function requestScopedSubmission({enabled,membership,kind,parentPostId=null,requestId,body,getSession,rpc,signal}){
 if(enabled!==true||!membership||!["men","women"].includes(membership.directory)||!validScopedMembershipReceipt(membership,membership,membership.userId)||!membership.member||!["post","comment"].includes(kind)||(kind==="comment"?!uuid(parentPostId):parentPostId!==null)||!uuid(requestId)||!validSubmissionText(body)||signal?.aborted)throw Error("Submission unavailable");
 const {directory,clubId,groupId,userId}=membership;
 const controller=new AbortController(),stop=()=>controller.abort();signal?.addEventListener("abort",stop,{once:true});if(signal?.aborted)stop();const timeout=setTimeout(stop,15000);let abort;
 try{
  const cancelled=new Promise((_,reject)=>{abort=()=>reject(Error("Submission not confirmed"));controller.signal.addEventListener("abort",abort,{once:true});if(controller.signal.aborted)abort();});
  const run=async()=>{
   const before=await getSession();if(controller.signal.aborted||!sessionOk(before,userId))throw Error("Session changed");
   const result=await rpc("fan_group_scoped_submit_text",{p_directory:directory,p_club:clubId,p_group:groupId,p_kind:kind,p_parent:parentPostId,p_request:requestId,p_body:body},before.token,controller.signal);
   const after=await getSession(),v=result?.data;
   if(controller.signal.aborted||!sessionOk(after,userId)||result?.error||!exact(v,["directory","clubId","groupId","userId","requestId","submissionId","kind","status","parentPostId"])||v.directory!==directory||!same(v.clubId,clubId)||!same(v.groupId,groupId)||!same(v.userId,userId)||!same(v.requestId,requestId)||!uuid(v.submissionId)||v.kind!==kind||v.status!=="pending"||(parentPostId===null?v.parentPostId!==null:!same(v.parentPostId,parentPostId)))throw Error("Submission not confirmed");
   return v;
  };
  return await Promise.race([cancelled,run()]);
 }finally{clearTimeout(timeout);if(abort)controller.signal.removeEventListener("abort",abort);signal?.removeEventListener("abort",stop);}
}
