const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
const email=x=>typeof x==="string"&&x.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x);
const time=x=>typeof x==="string"&&x.length<=40&&Number.isFinite(Date.parse(x));
const men=x=>x==="men";
const shape=(x,s)=>!!x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===Object.keys(s).length&&Object.entries(s).every(([k,v])=>Object.hasOwn(x,k)&&v(x[k]));
const schemas={list_clubs:{},list_staff:{clubId:uuid,directory:men},invite:{clubId:uuid,directory:men,email},accept:{invitationId:uuid},revoke:{clubId:uuid,directory:men,userId:uuid}};
export function validStaffRequest(x){return !!x&&typeof x==="object"&&Object.hasOwn(schemas,x.action)&&shape(x,{action:a=>a===x.action,...schemas[x.action]});}
const rows=(x,s)=>Array.isArray(x)&&x.length<=100&&x.every(v=>shape(v,s));
export function validStaffResponse(action,x){
 if(action==="list_clubs")return rows(x,{clubId:uuid,directory:men});
 if(action==="list_staff")return shape(x,{staff:v=>rows(v,{userId:uuid,acceptedAt:time}),invitations:v=>rows(v,{invitationId:uuid,email,expiresAt:time})});
 if(action==="invite")return shape(x,{invitationId:uuid});
 if(action==="accept")return shape(x,{clubId:uuid,directory:men});
 return action==="revoke"&&x===true;
}
function bounded(task,signal){return new Promise((resolve,reject)=>{if(signal.aborted){reject(Error("Cancelled"));return;}const stop=()=>reject(Error("Cancelled"));signal.addEventListener("abort",stop,{once:true});Promise.resolve().then(()=>{if(signal.aborted)throw Error("Cancelled");return task();}).then(resolve,reject).finally(()=>signal.removeEventListener("abort",stop));});}
export async function requestStaff({enabled,ownerId,getSession,rpc,operation,signal}){
 if(enabled!==true||!uuid(ownerId)||!validStaffRequest(operation)||signal?.aborted)throw Error("Staff management unavailable.");
 const c=new AbortController(),stop=()=>c.abort();signal?.addEventListener("abort",stop,{once:true});if(signal?.aborted)stop();const timer=setTimeout(stop,15000);
 try{
  const before=await bounded(getSession,c.signal);
  if(before?.userId!==ownerId||typeof before.token!=="string"||!before.token||before.token.length>8192||/\s/.test(before.token))throw Error("Session changed.");
  const response=await bounded(()=>rpc(operation,before.token,c.signal),c.signal);
  const after=await bounded(getSession,c.signal);
  if(after?.userId!==ownerId||after.token!==before.token||c.signal.aborted||response?.error||!validStaffResponse(operation.action,response?.data))throw Error("Staff request not confirmed. Refresh before retrying.");
  return response.data;
 }finally{clearTimeout(timer);signal?.removeEventListener("abort",stop);}
}
