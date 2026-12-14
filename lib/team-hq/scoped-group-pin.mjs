import {validScopedMembershipReceipt} from "./scoped-group-membership.mjs";
const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const same=(a,b)=>uuid(a)&&uuid(b)&&a.toLowerCase()===b.toLowerCase();
const exact=(v,keys)=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const sessionOk=(s,id)=>same(s?.userId,id)&&typeof s.token==="string"&&s.token.length>0&&s.token.length<=8192&&!/\s/.test(s.token);
const rowOk=r=>exact(r,["id","authorId","body","createdAt"])&&uuid(r.id)&&uuid(r.authorId)&&typeof r.body==="string"&&r.body.length<=20000&&typeof r.createdAt==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(r.createdAt)&&Number.isFinite(Date.parse(r.createdAt));
export async function requestScopedPin({enabled,scope,userId,membership,getSession,rpc,signal}){
 if(enabled!==true||!scope||!["men","women"].includes(scope.directory)||!uuid(scope.clubId)||!uuid(userId)||!validScopedMembershipReceipt(membership,scope,userId)||membership.member!==true||signal?.aborted)throw Error("Pin unavailable");
 const controller=new AbortController(),stop=()=>controller.abort();
 signal?.addEventListener("abort",stop,{once:true});if(signal?.aborted)stop();
 const timer=setTimeout(stop,15000);let abort;
 try{
  const cancelled=new Promise((_,reject)=>{abort=()=>reject(Error("Pin request cancelled"));controller.signal.addEventListener("abort",abort,{once:true});if(controller.signal.aborted)abort();});
  const run=async()=>{
   const before=await getSession();if(controller.signal.aborted||!sessionOk(before,userId))throw Error("Session changed");
   const result=await rpc("fan_group_scoped_get_pin",{p_directory:scope.directory,p_club:scope.clubId,p_group:membership.groupId},before.token,controller.signal);
   const after=await getSession(),v=result?.data;
   if(controller.signal.aborted||!sessionOk(after,userId)||result?.error||!exact(v,["directory","clubId","groupId","userId","post"])||v.directory!==scope.directory||!same(v.clubId,scope.clubId)||!same(v.groupId,membership.groupId)||!same(v.userId,userId)||(v.post!==null&&!rowOk(v.post)))throw Error("Pin not confirmed");
   return v.post;
  };
  return await Promise.race([cancelled,run()]);
 }finally{clearTimeout(timer);if(abort)controller.signal.removeEventListener("abort",abort);signal?.removeEventListener("abort",stop);}
}

const timestamp=v=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/.test(v)&&Number.isFinite(Date.parse(v));
export async function requestScopedPinManagement({enabled,scope,userId,operation,getSession,rpc,signal}){
 const queue=operation?.action==="queue"&&exact(operation,["action","cursor"])&&(operation.cursor===null||(exact(operation.cursor,["id","createdAt"])&&uuid(operation.cursor.id)&&timestamp(operation.cursor.createdAt)));
 const change=["pin","unpin"].includes(operation?.action)&&exact(operation,["action","groupId","postId","pinVersion"])&&uuid(operation.groupId)&&uuid(operation.postId)&&(operation.pinVersion===null||timestamp(operation.pinVersion));
 if(enabled!==true||!scope||!["men","women"].includes(scope.directory)||!uuid(scope.clubId)||!uuid(userId)||(!queue&&!change)||signal?.aborted)throw Error("Pin management unavailable");
 const controller=new AbortController(),stop=()=>controller.abort();signal?.addEventListener("abort",stop,{once:true});if(signal?.aborted)stop();const timer=setTimeout(stop,15000);let abort;
 try{
 const cancelled=new Promise((_,reject)=>{abort=()=>reject(Error("Pin management cancelled"));controller.signal.addEventListener("abort",abort,{once:true});if(controller.signal.aborted)abort();});
 const run=async()=>{
 const before=await getSession();if(controller.signal.aborted||!sessionOk(before,userId))throw Error("Session changed");
 const args={p_directory:scope.directory,p_club:scope.clubId,...(queue?{p_after_at:operation.cursor?.createdAt??null,p_after_id:operation.cursor?.id??null}:{p_group:operation.groupId,p_post:operation.postId,p_action:operation.action,p_expected_at:operation.pinVersion})};
 const r=await rpc(queue?"fan_group_scoped_pin_queue":"fan_group_scoped_change_pin",args,before.token,controller.signal);
 const after=await getSession(),v=r?.data;
 if(controller.signal.aborted||!sessionOk(after,userId)||r?.error||!exact(v,["directory","clubId","groupId","userId",...(queue?["posts","pinnedPostId","pinVersion"]:["postId","status"])])||v.directory!==scope.directory||!same(v.clubId,scope.clubId)||!uuid(v.groupId)||!same(v.userId,userId))throw Error("Pin action not confirmed");
 if(queue){if(!Array.isArray(v.posts)||v.posts.length>20||!v.posts.every(rowOk)||new Set(v.posts.map(x=>x.id.toLowerCase())).size!==v.posts.length||(v.pinnedPostId!==null&&!uuid(v.pinnedPostId))||(v.pinVersion!==null&&!timestamp(v.pinVersion))||(v.pinnedPostId!==null&&v.pinVersion===null))throw Error("Invalid pin queue");}
 else if(!same(v.groupId,operation.groupId)||!same(v.postId,operation.postId)||v.status!==(operation.action==="pin"?"pinned":"unpinned"))throw Error("Pin action not confirmed");
 return v;
 };
 return await Promise.race([cancelled,run()]);
 }finally{clearTimeout(timer);if(abort)controller.signal.removeEventListener("abort",abort);signal?.removeEventListener("abort",stop);}
}
