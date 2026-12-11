const uuid=v=>typeof v==="string"&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const dir=v=>v==="men"||v==="women";
const exact=(x,keys)=>x!==null&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===keys.length&&keys.every(k=>Object.hasOwn(x,k));
const same=(a,b)=>uuid(a)&&uuid(b)&&a.toLowerCase()===b.toLowerCase();
export function scopedMembershipAuthTransition(event,currentOwner,sessionOwner){
 const owner=event==="SIGNED_OUT"?"":(uuid(sessionOwner)?sessionOwner:"");
 return {owner,reset:owner!==currentOwner||event==="USER_UPDATED"||event==="SIGNED_OUT"};
}
const validSession=(session,userId)=>same(session?.userId,userId)&&typeof session?.token==="string"&&session.token.length>0&&session.token.length<=8192&&!/\s/.test(session.token);
export function validScopedMembershipReceipt(value,scope,userId,groupId){
 return exact(value,["groupId","directory","clubId","userId","member"])&&uuid(value.groupId)&&value.directory===scope.directory&&same(value.clubId,scope.clubId)&&same(value.userId,userId)&&typeof value.member==="boolean"&&(groupId===undefined||same(value.groupId,groupId));
}
export async function requestScopedMembership({enabled,scope,userId,operation,getSession,rpc,signal}){
 if(enabled!==true||!scope||!dir(scope.directory)||!uuid(scope.clubId)||!uuid(userId)||signal?.aborted||!operation)throw Error("Group unavailable");
 const summary=operation.action==="summary"&&exact(operation,["action"]);
 const mutate=["join","leave"].includes(operation.action)&&exact(operation,["action","groupId"])&&uuid(operation.groupId);
 if(!summary&&!mutate)throw Error("Invalid group operation");
 const controller=new AbortController(),stop=()=>controller.abort();
 signal?.addEventListener("abort",stop,{once:true});
 if(signal?.aborted)stop();
 const timeout=setTimeout(stop,15000);
 let abort;
 try{
  const cancelled=new Promise((_,reject)=>{abort=()=>reject(Error("Group request cancelled"));controller.signal.addEventListener("abort",abort,{once:true});if(controller.signal.aborted)abort();});
  const run=async()=>{
   if(controller.signal.aborted)throw Error("Cancelled");
   const before=await getSession();
   if(!validSession(before,userId)||controller.signal.aborted)throw Error("Session changed");
   const args={p_directory:scope.directory,p_club:scope.clubId,...(mutate?{p_group:operation.groupId,p_action:operation.action}:{})};
   const result=await rpc(summary?"fan_group_scoped_self_summary":"fan_group_scoped_self_mutate",args,before.token,controller.signal);
   const after=await getSession();
   if(controller.signal.aborted||!validSession(after,userId)||result?.error||!validScopedMembershipReceipt(result?.data,scope,userId,mutate?operation.groupId:undefined)||(mutate&&result.data.member!==(operation.action==="join")))throw Error("Group request not confirmed");
   return result.data;
  };
  return await Promise.race([cancelled,run()]);
 }finally{clearTimeout(timeout);if(abort)controller.signal.removeEventListener("abort",abort);signal?.removeEventListener("abort",stop);}
}
