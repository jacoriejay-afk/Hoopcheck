import {parseMarketOperation,marketMutationSucceeded} from "./player-market-request.mjs";
const unavailable=()=>({ok:false,error:"Player Market is not available yet."});
const invalid=()=>({ok:false,error:"Market request unavailable."});
const sessionError=()=>({ok:false,error:"Your session changed. Sign in and try again."});
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
const text=x=>typeof x==="string"&&x.length<=4000;
const nullable=x=>x===null||text(x);
const years=x=>x===null||Number.isInteger(x)&&x>=0&&x<=100;
const time=x=>typeof x==="string"&&x.length<=40&&Number.isFinite(Date.parse(x));
const state=x=>["submitted","viewed","shortlisted","withdrawn","closed"].includes(x);
const job={id:uuid,team_name:text,country:nullable,title:text,position:text,description:text,deadline:time,recruiter_username:nullable,recruiter_display_name:nullable,recruiter_role:nullable};
const schemas={
 discover:{player_id:uuid,username:nullable,display_name:nullable,position:nullable,years_pro:years,available_from:time,expires_at:time},
 jobs:job,
 my_applications:{id:uuid,opportunity_id:uuid,status:state,submitted_at:time},
 recruiter_teams:{team_id:uuid,team_name:text,country:nullable},
 recruiter_jobs:{id:uuid,team_id:uuid,team_name:text,title:text,position:text,status:x=>["draft","active","filled","closed"].includes(x),deadline:time},
 recruiter_applicants:{id:uuid,opportunity_id:uuid,player_id:uuid,display_name:nullable,position:nullable,years_pro:years,status:state,submitted_at:time},
 my_matching_alerts:{...job,match_reason:text}
};
function shape(value,schema){
 return !!value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).length===Object.keys(schema).length&&Object.entries(schema).every(([key,validate])=>Object.hasOwn(value,key)&&validate(value[key]));
}
export function validMarketResponse(action,data){
 if(Object.hasOwn(schemas,action))return Array.isArray(data)&&data.length<=100&&data.every(row=>shape(row,schemas[action]));
 if(action==="my_alert_preferences")return shape(data,{enabled:x=>typeof x==="boolean",position:x=>text(x)&&x.length<=40,country:x=>text(x)&&x.length<=80});
 return marketMutationSucceeded(action,data);
}
const MARKET_DEADLINE_MS=15000;
function bounded(task,signal){
 return new Promise((resolve,reject)=>{
  if(signal.aborted){reject(Error("Cancelled"));return;}
  const cancel=()=>reject(Error("Cancelled"));
  signal.addEventListener("abort",cancel,{once:true});
  Promise.resolve().then(()=>{if(signal.aborted)throw Error("Cancelled");return task();}).then(resolve,reject).finally(()=>signal.removeEventListener("abort",cancel));
 });
}
function nativeEndpoint(origin){
 if(typeof origin!=="string"||!origin.trim())return null;
 try{
  const url=new URL(origin.trim());
  if(url.protocol!=="https:"||url.username||url.password||url.port||url.pathname!=="/"||url.search||url.hash)return null;
  return url.origin+"/api/player-market";
 }catch{return null;}
}
const applicationUncertain=()=>({ok:false,error:"Application change could not be confirmed. Check Applications before retrying."});
const recruiterUncertain=()=>({ok:false,error:"Recruiting change could not be confirmed. Refresh and check status before retrying."});
const alertsUncertain=()=>({ok:false,error:"Alert preferences could not be confirmed. Refresh before retrying."});
export function createMarketTransport({enabled,ownerId,getSession,fetcher,platform,apiOrigin}){
 const endpoint=platform==="web"?"/api/player-market":platform==="native"?nativeEndpoint(apiOrigin):null;
 return async(input,signal)=>{
  if(enabled!==true||!endpoint)return unavailable();
  const operation=parseMarketOperation(input);
  if(!uuid(ownerId)||!operation||signal?.aborted)return invalid();
  const controller=new AbortController();
  const cancel=()=>controller.abort();
  signal?.addEventListener("abort",cancel,{once:true});
  if(signal?.aborted)cancel();
  const timer=setTimeout(cancel,MARKET_DEADLINE_MS);
  const active=controller.signal;
  const applicationWrite=operation.action==="apply"||operation.action==="withdraw";
  const recruiterWrite=["draft_job","close_job","recruiter_transition"].includes(operation.action);
  const alertsWrite=operation.action==="set_alert_preferences";
  let dispatched=false;
  const failed=()=>dispatched?(applicationWrite?applicationUncertain():recruiterWrite?recruiterUncertain():alertsWrite?alertsUncertain():invalid()):invalid();
  const sessionFailed=()=>dispatched&&(applicationWrite||recruiterWrite||alertsWrite)?failed():sessionError();
  try{
   const expected=platform==="native"?endpoint:new URL(endpoint,globalThis.location?.origin||"https://hoopcheck.online").href;
   const session=await bounded(getSession,active);
   if(session?.userId!==ownerId||typeof session.token!=="string"||!session.token||session.token.length>8192||/\s/.test(session.token)||active.aborted)return sessionError();
   const send=op=>bounded(()=>fetcher(endpoint,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.token},body:JSON.stringify(op),redirect:"error",cache:"no-store",signal:active}),active);
   dispatched=true;
   const response=await send(operation);
   if(active.aborted||response.redirected||response.url!==expected)return failed();
   const current=await bounded(getSession,active);
   if(current?.userId!==ownerId||current.token!==session.token||active.aborted)return sessionFailed();
   if(response.status===503)return applicationWrite||recruiterWrite||alertsWrite?failed():unavailable();
   if(!response.ok)return failed();
   const declared=response.headers?.get("content-length");
   if(declared!=null&&(!/^\d+$/.test(declared)||Number(declared)>524288))return failed();
   const raw=await bounded(()=>response.text(),active);
   if(typeof raw!=="string"||raw.length>524288||active.aborted)return failed();
   const body=JSON.parse(raw);
   const final=await bounded(getSession,active);
   if(final?.userId!==ownerId||final.token!==session.token||active.aborted)return sessionFailed();
   if(body?.ok!==true||!validMarketResponse(operation.action,body.data))return failed();
   if(operation.action==="recruiter_applicants"&&(body.data.length>24||body.data.some(row=>row.opportunity_id.toLowerCase()!==operation.jobId.toLowerCase())||new Set(body.data.map(row=>row.id.toLowerCase())).size!==body.data.length))return failed();
   if(operation.action==="recruiter_jobs"&&(body.data.length>24||new Set(body.data.map(row=>row.id.toLowerCase())).size!==body.data.length))return failed();
   if(applicationWrite){
    // A successful write receipt alone is not persisted application evidence.
    // Use the original bearer and remaining deadline. Never retry the write.
    const uncertain=applicationUncertain();
    try{
     const readback=await send({action:"my_applications"});
     if(active.aborted||readback.redirected||readback.url!==expected||!readback.ok)return uncertain;
     const length=readback.headers?.get("content-length");
     if(length!=null&&(!/^\d+$/.test(length)||Number(length)>524288))return uncertain;
     const receipt=await bounded(()=>readback.text(),active);
     if(typeof receipt!=="string"||receipt.length>524288||active.aborted)return uncertain;
     const rows=JSON.parse(receipt);
     const after=await bounded(getSession,active);
     if(after?.userId!==ownerId||after.token!==session.token||active.aborted)return uncertain;
     if(rows?.ok!==true||!validMarketResponse("my_applications",rows.data))return uncertain;
     const seen=new Set();
     for(const row of rows.data){const id=row.id.toLowerCase();if(seen.has(id))return uncertain;seen.add(id);}
     const match=rows.data.filter(row=>row.id.toLowerCase()===(operation.action==="apply"?body.data:operation.applicationId).toLowerCase());
     if(match.length!==1)return uncertain;
     if(operation.action==="apply"?(match[0].opportunity_id.toLowerCase()!==operation.jobId.toLowerCase()||!["submitted","viewed","shortlisted"].includes(match[0].status)):match[0].status!=="withdrawn")return uncertain;
    }catch{return uncertain;}
   }
   if(operation.action==="set_alert_preferences"){
    const uncertain=alertsUncertain();
    try{
     const readback=await send({action:"my_alert_preferences"});
     if(active.aborted||readback.redirected||readback.url!==expected||!readback.ok)return uncertain;
     const length=readback.headers?.get("content-length");
     if(length!=null&&(!/^\d+$/.test(length)||Number(length)>524288))return uncertain;
     const raw=await bounded(()=>readback.text(),active);
     if(typeof raw!=="string"||raw.length>524288||active.aborted)return uncertain;
     const receipt=JSON.parse(raw),after=await bounded(getSession,active);
     if(after?.userId!==ownerId||after.token!==session.token||active.aborted)return uncertain;
     if(receipt?.ok!==true||!validMarketResponse("my_alert_preferences",receipt.data)||receipt.data.enabled!==operation.enabled||receipt.data.position!==operation.position.replace(/^ +| +$/g,"")||receipt.data.country!==operation.country.replace(/^ +| +$/g,""))return uncertain;
    }catch{return uncertain;}
   }
   return {ok:true,data:body.data};
  }catch{return failed();}
  finally{clearTimeout(timer);signal?.removeEventListener("abort",cancel);controller.abort();}
 };
}
