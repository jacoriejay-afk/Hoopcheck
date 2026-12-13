const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
const email=x=>typeof x==="string"&&x.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(x);
const time=x=>typeof x==="string"&&x.length<=40&&Number.isFinite(Date.parse(x));
// An explicit UTC end-of-day avoids locale and device-timezone ambiguity.
export function rosterExpiryFromDate(value){
 if(typeof value!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(value))return null;
 const iso=value+"T23:59:59.999Z",ms=Date.parse(iso);
 return Number.isFinite(ms)&&new Date(ms).toISOString()===iso&&value.slice(0,4)!=="0000"?iso:null;
}
const expiryTime=x=>typeof x==="string"&&rosterExpiryFromDate(x.slice(0,10))===x;
const men=x=>x==="men";
const directory=x=>x==="men"||x==="women";
export const staffClubKey=x=>x&&uuid(x.clubId)&&directory(x.directory)?`${x.directory}:${x.clubId.toLowerCase()}`:"";
const shape=(x,s)=>!!x&&typeof x==="object"&&!Array.isArray(x)&&Object.keys(x).length===Object.keys(s).length&&Object.entries(s).every(([k,v])=>Object.hasOwn(x,k)&&v(x[k]));
const schemas={list_clubs:{},list_staff:{clubId:uuid,directory:men},invite:{clubId:uuid,directory:men,email},accept:{invitationId:uuid},revoke:{clubId:uuid,directory:men,userId:uuid}};
const boundedText=(min,max)=>value=>typeof value==="string"&&value.trim().length>=min&&value.length<=max;
const rosterScope={clubId:uuid,directory};
const capabilityRequests={
 reply_submit:{...rosterScope,reviewId:uuid,body:boundedText(1,2000)},
 roster_clubs:{},
 roster_list:rosterScope,
 roster_create:{...rosterScope,title:boundedText(3,160),season:boundedText(0,80),description:boundedText(0,2000)},
 roster_close:{...rosterScope,openingId:uuid},
 roster_set_expiry:{...rosterScope,openingId:uuid,expiresAt:expiryTime}
};
const openingSchema={...rosterScope,id:uuid,title:boundedText(3,160),season:v=>v===null||boundedText(0,80)(v),description:v=>v===null||boundedText(0,2000)(v),status:v=>v==="open"||v==="closed",createdAt:time,expiresAt:v=>v===null||time(v)};
function validCapabilityResult(op,result){
 if(op.action==="roster_clubs")return validStaffResponse("list_clubs",result,true);
 const matches=row=>staffClubKey(row)===staffClubKey(op);
 if(op.action==="reply_submit")return shape(result,{...rosterScope,id:uuid,reviewId:uuid,state:v=>v==="pending"})&&matches(result)&&result.reviewId===op.reviewId;
 if(op.action==="roster_list")return rows(result,openingSchema)&&result.every(matches)&&new Set(result.map(row=>row.id)).size===result.length;
 if(op.action==="roster_close")return shape(result,{...rosterScope,id:uuid,status:v=>v==="closed"})&&matches(result)&&result.id===op.openingId;
 if(op.action==="roster_set_expiry")return shape(result,{...rosterScope,id:uuid,status:v=>v==="open",expiresAt:time})&&matches(result)&&result.id===op.openingId&&Date.parse(result.expiresAt)===Date.parse(op.expiresAt);
 return shape(result,openingSchema)&&matches(result)&&result.status==="open"&&result.title===op.title.trim()&&result.season===(op.season.trim()||null)&&result.description===(op.description.trim()||null)&&result.expiresAt===null;
}
export function validStaffRequest(x,scoped=false){if(scoped===true&&x&&Object.hasOwn(capabilityRequests,x.action))return shape(x,{action:a=>a===x.action,...capabilityRequests[x.action]});if(!x||typeof x!=="object"||!Object.hasOwn(schemas,x.action))return false;const s=schemas[x.action];return shape(x,{action:a=>a===x.action,...s,...(scoped===true&&Object.hasOwn(s,"directory")?{directory}:{})});}
const rows=(x,s)=>Array.isArray(x)&&x.length<=100&&x.every(v=>shape(v,s));
export function validStaffResponse(action,x,scoped=false){
 const validDirectory=scoped===true?directory:men;
 if(action==="list_clubs")return rows(x,{clubId:uuid,directory:validDirectory})&&new Set(x.map(staffClubKey)).size===x.length;
 if(action==="list_staff")return shape(x,{staff:v=>rows(v,{userId:uuid,acceptedAt:time})&&new Set(v.map(r=>r.userId.toLowerCase())).size===v.length,invitations:v=>rows(v,{invitationId:uuid,email,expiresAt:time})&&new Set(v.map(r=>r.invitationId.toLowerCase())).size===v.length});
 if(action==="invite")return shape(x,{invitationId:uuid});
 if(action==="accept")return shape(x,{clubId:uuid,directory:validDirectory});
 return action==="revoke"&&x===true;
}
function bounded(task,signal){return new Promise((resolve,reject)=>{if(signal.aborted){reject(Error("Cancelled"));return;}const stop=()=>reject(Error("Cancelled"));signal.addEventListener("abort",stop,{once:true});Promise.resolve().then(()=>{if(signal.aborted)throw Error("Cancelled");return task();}).then(resolve,reject).finally(()=>signal.removeEventListener("abort",stop));});}
export async function requestStaff({enabled,ownerId,getSession,rpc,operation,signal,scoped=false}){
 if(enabled!==true||!uuid(ownerId)||!validStaffRequest(operation,scoped)||signal?.aborted)throw Error("Staff management unavailable.");
 const c=new AbortController(),stop=()=>c.abort();signal?.addEventListener("abort",stop,{once:true});if(signal?.aborted)stop();const timer=setTimeout(stop,15000);
 try{
  const before=await bounded(getSession,c.signal);
  if(before?.userId!==ownerId||typeof before.token!=="string"||!before.token||before.token.length>8192||/\s/.test(before.token))throw Error("Session changed.");
  const response=await bounded(()=>rpc(operation,before.token,c.signal),c.signal);
  const after=await bounded(getSession,c.signal);
  if(after?.userId!==ownerId||after.token!==before.token||c.signal.aborted||response?.error||!(Object.hasOwn(capabilityRequests,operation.action)?validCapabilityResult(operation,response?.data):validStaffResponse(operation.action,response?.data,scoped)))throw Error("Staff request not confirmed. Refresh before retrying.");
  return response.data;
 }finally{clearTimeout(timer);signal?.removeEventListener("abort",stop);}
}

// Mutations and their readback share an exact initiating bearer and deadline.
// No automatic replay after a lost response. A bounded list cannot prove
// revocation by absence when it may be truncated.
export async function requestStaffConfirmed(input){
 const op=input.operation,c=new AbortController(),stop=()=>c.abort();
 input.signal?.addEventListener("abort",stop,{once:true});if(input.signal?.aborted)stop();
 const timer=setTimeout(stop,15000);let initial=null;
 const getSession=async()=>{
  const next=await bounded(input.getSession,c.signal);
  if(!next||next.userId!==input.ownerId||initial&&(next.userId!==initial.userId||next.token!==initial.token))return null;
  initial=next;return next;
 };
 const run=operation=>requestStaff({...input,operation,getSession,signal:c.signal});
 const fail=()=>Error("Staff request not confirmed. Refresh before retrying.");
 try{
  const receipt=await run(op);
  let readback=null;
  if(["roster_create","roster_close","roster_set_expiry"].includes(op.action)){
   readback=await run({action:"roster_list",clubId:op.clubId,directory:op.directory});
   const row=readback.find(r=>r.id===receipt.id);
   if(!row||!Object.entries(receipt).every(([key,value])=>["createdAt","expiresAt"].includes(key)&&value!==null?Date.parse(row[key])===Date.parse(value):row[key]===value))throw fail();
  }else if(op.action==="invite"||op.action==="revoke"){
   readback=await run({action:"list_staff",clubId:op.clubId,directory:op.directory});
   if(op.action==="invite"){
    if(!readback.invitations.some(i=>i.invitationId===receipt.invitationId&&i.email.toLowerCase()===op.email.trim().toLowerCase()))throw fail();
   }else if(readback.staff.length>=100||readback.staff.some(s=>s.userId.toLowerCase()===op.userId.toLowerCase()))throw fail();
  }else if(op.action==="accept"&&input.scoped===true){
   readback=await run({action:"roster_clubs"});
   if(!readback.some(club=>staffClubKey(club)===staffClubKey(receipt)))throw fail();
  }
  return {receipt,readback};
 }finally{clearTimeout(timer);input.signal?.removeEventListener("abort",stop);}
}

/** An accepted invitation confirms a scoped grant, not an owner claim. Only use the
 * read-back roster club list, never promote it to the owner-management list. */
export function acceptedStaffClubAccess(receipt,readback){
 if(!validStaffResponse("accept",receipt,true)||!validStaffResponse("list_clubs",readback,true))throw Error("Invitation access could not be confirmed.");
 const key=staffClubKey(receipt);
 if(!readback.some(club=>staffClubKey(club)===key))throw Error("Invitation access could not be confirmed.");
 return {clubs:readback,selected:key,rosterOnly:true};
}
