import {playerMarketQaOrigin,playerMarketQaToken} from "./player-market-qa.mjs";
import {parseMarketOperation,marketMutationSucceeded} from "./player-market-request.mjs";
const unavailable=()=>({ok:false,error:"Player Market is not available yet."});
const invalid=()=>({ok:false,error:"Market request unavailable."});
const serviceError=()=>({ok:false,error:"Player Market couldn’t confirm this request. Refresh before retrying."});
const responseError=()=>({ok:false,error:"Player Market returned an unexpected response. Refresh before retrying."});
const failureCopy={
 403:{verify:"Finish account verification or two-step authentication before using Player Market.",restricted:"Player Market is not available for this account.",premium:"Player Market requires an active HoopCheck Premium membership."},
 503:{unavailable:"Player Market access could not be verified. Try again.",unconfirmed:"Player Market couldn’t confirm this request. Refresh before retrying."}
};
const sessionError=()=>({ok:false,error:"Your session changed. Sign in and try again."});
const uuid=x=>typeof x==="string"&&/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(x);
const text=x=>typeof x==="string"&&x.length<=4000;
const nullable=x=>x===null||text(x);
const years=x=>x===null||Number.isInteger(x)&&x>=0&&x<=100;
const time=x=>typeof x==="string"&&x.length<=40&&Number.isFinite(Date.parse(x));
const state=x=>["submitted","viewed","shortlisted","withdrawn","closed"].includes(x);
const job={id:uuid,team_name:text,country:nullable,title:text,position:text,description:text,deadline:time,recruiter_username:nullable,recruiter_display_name:nullable,recruiter_role:nullable};
const player={player_id:uuid,username:nullable,display_name:nullable,position:nullable,years_pro:years,available_from:time,expires_at:time};
const division=x=>x===null||x==="mens"||x==="womens";
const schemas={
 discover_division:{...player,division},
 jobs_division:{...job,division},
 discover:player,
 scout_players:player,
 my_board:{...player,saved_at:time},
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
 if(action==="my_board"||action==="scout_players"||action==="discover_division")return Array.isArray(data)&&data.length<=24&&data.every(row=>shape(row,schemas[action]))&&new Set(data.map(row=>row.player_id.toLowerCase())).size===data.length;
 if(action==="jobs_division")return Array.isArray(data)&&data.length<=24&&data.every(row=>shape(row,schemas[action]))&&new Set(data.map(row=>row.id.toLowerCase())).size===data.length;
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
export function createMarketTransport({enabled,ownerId,getSession,fetcher,platform,qa}){
 const qaOrigin=qa===undefined?null:playerMarketQaOrigin(qa);
 const endpoint=qa!==undefined
  ? (qaOrigin&&(platform==="native"||(platform==="web"&&globalThis.location?.origin===qaOrigin)) ? qaOrigin+"/api/player-market" : null)
  : platform==="web"?"/api/player-market":platform==="native"?"https://hoopcheck.online/api/player-market":null;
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
  try{
   const expected=(qaOrigin||platform==="native")?endpoint:new URL(endpoint,globalThis.location?.origin||"https://hoopcheck.online").href;
   const session=await bounded(getSession,active);
   if(session?.userId!==ownerId||typeof session.token!=="string"||!session.token||session.token.length>8192||/\s/.test(session.token)||active.aborted)return sessionError();
   if(qaOrigin&&!playerMarketQaToken(session.token,ownerId))return unavailable();
   const send=op=>bounded(()=>fetcher(endpoint,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session.token},body:JSON.stringify(op),redirect:"error",cache:"no-store",signal:active}),active);
   const response=await send(operation);
   if(active.aborted||response.redirected||response.url!==expected)return invalid();
   const current=await bounded(getSession,active);
   if(current?.userId!==ownerId||current.token!==session.token||active.aborted)return sessionError();
   if(response.status===401)return sessionError();
   if(!response.ok&&response.status!==403&&response.status!==503)return serviceError();
   const declared=response.headers?.get("content-length");
   if(declared!=null&&(!/^\d+$/.test(declared)||Number(declared)>524288))return responseError();
   const raw=await bounded(()=>response.text(),active);
   if(typeof raw!=="string"||raw.length>524288||active.aborted)return responseError();
   let body;try{body=JSON.parse(raw);}catch{return responseError();}
   const final=await bounded(getSession,active);
   if(final?.userId!==ownerId||final.token!==session.token||active.aborted)return sessionError();
   if(!response.ok){
    if(response.status===503&&body?.ok===false&&body.code==="held")return unavailable();
    const codes=failureCopy[response.status];
    if(body?.ok===false&&typeof body.code==="string"&&codes&&Object.hasOwn(codes,body.code))return {ok:false,error:codes[body.code]};
    return serviceError();
   }
   if(body?.ok!==true||!validMarketResponse(operation.action,body.data))return responseError();
   if((operation.action==="discover_division"||operation.action==="jobs_division")&&operation.division!=="all"&&body.data.some(row=>row.division!==operation.division))return responseError();
   if(operation.action==="apply"||operation.action==="withdraw"){
    // A successful write receipt alone is not persisted application evidence.
    // Use the original bearer and remaining deadline. Never retry the write.
    const uncertain={ok:false,error:"Application change could not be confirmed. Check Applications before retrying."};
    try{
     const readback=await send({action:"my_applications"});
     if(active.aborted||readback.redirected||readback.url!==expected||!readback.ok)return uncertain;
     const length=readback.headers?.get("content-length");
     if(length!=null&&(!/^\d+$/.test(length)||Number(length)>524288))return uncertain;
     const receipt=await bounded(()=>readback.text(),active);
     if(typeof receipt!=="string"||receipt.length>524288||active.aborted)return uncertain;
     const rows=JSON.parse(receipt);
     const after=await bounded(getSession,active);
     if(after?.userId!==ownerId||after.token!==session.token||active.aborted)return sessionError();
     if(rows?.ok!==true||!validMarketResponse("my_applications",rows.data))return uncertain;
     const seen=new Set();
     for(const row of rows.data){const id=row.id.toLowerCase();if(seen.has(id))return uncertain;seen.add(id);}
     const match=rows.data.filter(row=>row.id.toLowerCase()===(operation.action==="apply"?body.data:operation.applicationId).toLowerCase());
     if(match.length!==1)return uncertain;
     if(operation.action==="apply"?(match[0].opportunity_id.toLowerCase()!==operation.jobId.toLowerCase()||!["submitted","viewed","shortlisted"].includes(match[0].status)):match[0].status!=="withdrawn")return uncertain;
    }catch{return uncertain;}
   }
   return {ok:true,data:body.data};
  }catch{return serviceError();}
  finally{clearTimeout(timer);signal?.removeEventListener("abort",cancel);controller.abort();}
 };
}
