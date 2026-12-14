import {validScopedMembershipReceipt} from "./scoped-group-membership.mjs";
import {validSubmissionText} from "./scoped-group-submission.mjs";
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const sessionOk=(v,id)=>v?.userId===id&&typeof v.token==="string"&&v.token.length>0&&v.token.length<=8192&&!/\s/.test(v.token);
export function validScopedPhotoFile(file){return !!file&&["image/jpeg","image/png","image/webp"].includes(file.type)&&Number.isSafeInteger(file.size)&&file.size>=12&&file.size<=4194304;}
export async function requestScopedPhoto({enabled,membership,requestId,caption,file,getSession,send,signal}){
 if(enabled!==true||!membership||!validScopedMembershipReceipt(membership,membership,membership.userId)||!membership.member||!uuid(requestId)||!validSubmissionText(caption)||!validScopedPhotoFile(file)||signal?.aborted)throw Error("Photo unavailable");
 const {directory,clubId,groupId,userId}=membership;
 if(![clubId,groupId,userId].every(uuid))throw Error("Invalid photo scope");
 const controller=new AbortController(),stop=()=>controller.abort();signal?.addEventListener("abort",stop,{once:true});if(signal?.aborted)stop();const timer=setTimeout(stop,60000);let abort;
 try{
  const cancelled=new Promise((_,reject)=>{abort=()=>reject(Error("Photo not confirmed"));controller.signal.addEventListener("abort",abort,{once:true});if(controller.signal.aborted)abort();});
  const run=async()=>{
   const before=await getSession();if(controller.signal.aborted||!sessionOk(before,userId))throw Error("Session changed");
   const v=await send({directory,clubId,groupId,requestId,caption,file,token:before.token,signal:controller.signal});
   const after=await getSession();
   if(controller.signal.aborted||!sessionOk(after,userId)||!exact(v,["ok","directory","clubId","groupId","userId","requestId","submissionId","mediaId","status","published"])||v.ok!==true||v.directory!==directory||v.clubId!==clubId||v.groupId!==groupId||v.userId!==userId||v.requestId!==requestId||!uuid(v.submissionId)||!uuid(v.mediaId)||v.status!=="staged_verified"||v.published!==false)throw Error("Photo not confirmed");
   return v;
  };
  return await Promise.race([cancelled,run()]);
 }finally{clearTimeout(timer);if(abort)controller.signal.removeEventListener("abort",abort);signal?.removeEventListener("abort",stop);}
}
