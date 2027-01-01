// REVIEW ONLY; one protected Test-only V10 run. No production calls or logs of data/tokens.
import {randomBytes} from "node:crypto";
import {keyContract,REF,ORIGIN} from "../account-export-v5-qualification/admission.mjs";
import {factorCredentials,totp,totpWaitMs} from "./mfa.mjs";
import {readJsonResponse,ResponseContractError} from "./http-response.mjs";
const e=process.env,scope="owned-records-v10-private-chat",uuid=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
let safeStatus="none",safeFailure="none";
const must=x=>{if(!x){if(safeFailure==="none")safeFailure="guard";throw Error("Exact V10 qualification held")}};
const permit=e.V10_QUALIFICATION_PERMIT,run=Number(e.GITHUB_RUN_ID),revision=e.GITHUB_SHA,svc=e.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY,anon=e.V10_QUALIFICATION_ANON_KEY;
must(e.GITHUB_REPOSITORY_ID==="1398296057"&&e.GITHUB_ACTOR_ID==="336123767"&&e.GITHUB_EVENT_NAME==="workflow_dispatch"&&e.GITHUB_RUN_ATTEMPT==="1"&&e.GITHUB_REF==="refs/heads/main"&&Number.isSafeInteger(run)&&run>0&&/^[0-9a-f]{40}$/.test(revision??"")&&uuid.test(permit??"")&&e.V10_QUALIFICATION_ENABLED==="true"&&e.V10_QUALIFICATION_PROJECT_REF===REF&&e.NEXT_PUBLIC_SUPABASE_URL===ORIGIN);
must(["V10_ORDINARY_RUN_FLAG","V10_MEDIA_FLAG","V10_V5_FLAG","ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY","STRIPE_SECRET_KEY","APPLE_IAP_PRIVATE_KEY","MUX_TOKEN_ID","MUX_TOKEN_SECRET"].every(k=>!e[k]));
must(keyContract(svc,"service_role")==="pass"&&keyContract(anon,"anon")==="pass");
const actors={owner:{slot:"owner",id:null,token:null,session:null,factor:null},observer:{slot:"observer",id:null,token:null,session:null,factor:null}};
let reserved=false,disarmed=false,job=null,stage="reserve";
const email=a=>"export-v10-"+permit+"-"+a.slot+"@example.invalid";
function claims(token,a,aal){
 must(typeof token==="string");const c=JSON.parse(Buffer.from(token.split(".")[1],"base64url"));
 must(c.sub===a.id&&c.role==="authenticated"&&c.aal===aal&&c.is_anonymous!==true&&!c.client_id&&uuid.test(c.session_id??""));a.session=c.session_id;a.token=token;
}
async function waitForTotpWindow(){
 const delay=totpWaitMs(Date.now(),8000);
 if(delay>0) await new Promise(resolve=>setTimeout(resolve,delay));
}
async function call(path,{method="POST",actor=null,admin=false,body,allowDeny=false,max=1048576}={}){
 const u=new URL(path,ORIGIN);
 must(u.origin===ORIGIN&&!u.username&&!u.password&&!u.hash&&!(admin&&actor));
 const allowed=(admin&&method==="POST"&&u.pathname==="/rest/v1/rpc/account_export_v10_qualification_once")
 ||(admin&&method==="POST"&&u.pathname==="/auth/v1/admin/users"&&Object.values(actors).some(a=>!a.id&&body.email===email(a)&&body.app_metadata?.hc_v10_fixture_permit===permit&&body.app_metadata?.hc_v10_fixture_slot===a.slot&&body.email_confirm===true))
 ||(admin&&method==="PUT"&&Object.values(actors).some(a=>a.id&&u.pathname==="/auth/v1/admin/users/"+a.id)&&body.ban_duration==="8760h")
 ||(!admin&&!actor&&method==="POST"&&u.pathname==="/auth/v1/token"&&u.searchParams.get("grant_type")==="password"&&Object.values(actors).some(a=>a.id&&!a.token&&body.email===email(a)))
 ||(!admin&&actor?.token&&method==="GET"&&u.pathname==="/auth/v1/user")
 ||(!admin&&actor?.token&&method==="POST"&&(u.pathname==="/auth/v1/factors"||actor.factor&&(u.pathname==="/auth/v1/factors/"+actor.factor+"/challenge"||u.pathname==="/auth/v1/factors/"+actor.factor+"/verify")))
 ||(!admin&&actor?.token&&method==="POST"&&u.pathname==="/auth/v1/logout"&&u.searchParams.get("scope")==="global")
 ||(!admin&&method==="POST"&&u.pathname==="/rest/v1/rpc/account_export_job_v10"&&job&&body.p_job===job&&body.p_supported_scope===scope&&(actor?.slot==="owner"||body.p_action==="status"));
 must(allowed);
 const headers={apikey:admin?svc:anon,Authorization:"Bearer "+(admin?svc:actor?.token??anon),Accept:"application/json"};
 let response;
 try{response=await fetch(u,{method,headers:{...headers,...(body===undefined?{}:{"Content-Type":"application/json"})},...(body===undefined?{}:{body:JSON.stringify(body)}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});}
 catch{safeFailure="transport";throw Error("Exact V10 request held");}
 safeStatus=String(response.status);
 if(response.redirected||response.url!==u.href){safeFailure="response_origin";throw Error("Exact V10 request held");}
 if(allowDeny){must(!response.ok&&(actor?.slot==="observer"?response.status===403:[401,403].includes(response.status)));}
 else if(!response.ok){safeFailure="http";throw Error("Exact V10 request held");}
 if(response.status===204)return null;
 let payload;
 try{payload=await readJsonResponse(response,max);}
 catch(error){safeFailure=error instanceof ResponseContractError?error.code:"response_read";throw Error("Exact V10 request held");}
 if(allowDeny){must(payload?.code==="42501");return null;}
 return payload;
}
async function broker(action){
 const b={p_permit:permit,p_run:run,p_revision:revision,p_action:action,p_owner:actors.owner.id,p_owner_session:actors.owner.session,p_observer:actors.observer.id,p_observer_session:actors.observer.session};
 return call("/rest/v1/rpc/account_export_v10_qualification_once",{admin:true,body:b});
}
async function actorSetup(a){
 stage="synthetic "+a.slot+" create";
 let password=randomBytes(32).toString("base64url")+"!Aa1";
 const created=await call("/auth/v1/admin/users",{admin:true,body:{email:email(a),password,email_confirm:true,app_metadata:{hc_v10_fixture_permit:permit,hc_v10_fixture_slot:a.slot}}});
 const u=created?.user??created;must(uuid.test(u?.id??"")&&u.email===email(a));a.id=u.id;
 stage="synthetic "+a.slot+" password sign-in";
 const logged=await call("/auth/v1/token?grant_type=password",{body:{email:email(a),password}});password=null;must(logged.user?.id===a.id);claims(logged.access_token,a,"aal1");
 stage="synthetic "+a.slot+" MFA enrollment";
 // Supabase includes an SVG rectangle for every QR module in this response.
 // Bound this one response separately while retaining the smaller default.
 const enrollment=await call("/auth/v1/factors",{actor:a,max:4*1024*1024,body:{factor_type:"totp",friendly_name:"V10 isolated fixture"}});
 stage="synthetic "+a.slot+" MFA enrollment response";
 const factor=factorCredentials(enrollment);a.factor=factor.id;
 stage="synthetic "+a.slot+" MFA challenge";
 await waitForTotpWindow();
 const start=await call("/auth/v1/factors/"+a.factor+"/challenge",{actor:a,body:{}});must(uuid.test(start?.id??""));
 stage="synthetic "+a.slot+" MFA verification";
 await waitForTotpWindow();
 const verified=await call("/auth/v1/factors/"+a.factor+"/verify",{actor:a,body:{challenge_id:start.id,code:totp(factor.secret)}});claims(verified.access_token,a,"aal2");
 stage="synthetic "+a.slot+" signed-session readback";
 const current=await call("/auth/v1/user",{actor:a,method:"GET"});must((current?.user??current)?.id===a.id);
}
const rpc=(actor,action,after=0,allowDeny=false)=>call("/rest/v1/rpc/account_export_job_v10",{actor,body:{p_action:action,p_job:job,p_after:after,p_supported_scope:scope},allowDeny});
async function cleanup(){
 for(const a of Object.values(actors)){
  if(a.token){await call("/auth/v1/logout?scope=global",{actor:a});a.token=null;}
  if(a.id){const u=await call("/auth/v1/admin/users/"+a.id,{admin:true,method:"PUT",body:{password:randomBytes(32).toString("base64url")+"!Aa1",ban_duration:"8760h"}});must((u?.user??u)?.id===a.id);}
 }
}
async function main(){
 try{
  const res=await broker("reserve");must(res?.state==="reserved"&&uuid.test(res.job_id??""));job=res.job_id;reserved=true;
  await actorSetup(actors.owner);await actorSetup(actors.observer);must(actors.owner.id!==actors.observer.id&&actors.owner.session!==actors.observer.session);
  stage="bind";must((await broker("bind"))?.state==="bound");
  stage="request";const req=await rpc(actors.owner,"request");must(req?.id===job&&req.scope===scope&&req.state==="queued"&&req.complete===false);
  stage="worker";const w=await broker("work");must(w?.state==="worked"&&Number.isSafeInteger(w.row_count)&&w.row_count>0&&w.row_count<=1000);
  stage="signed denial";await rpc(actors.observer,"status",0,true);await rpc(null,"status",0,true);
  const ready=await rpc(actors.owner,"status");must(ready?.id===job&&ready.scope===scope&&ready.state==="ready"&&ready.row_count===w.row_count&&ready.complete===false&&Date.parse(ready.expires_at)>Date.now());
  stage="signed download";let after=0,rows=0,own=0,profile=0,account=0,chat=0;
  for(let i=0;i<20;i++){
   const page=await rpc(actors.owner,"download",after);must(page?.scope===scope&&page.id===job&&page.complete===false&&page.row_count===w.row_count&&Array.isArray(page.rows)&&page.rows.length===Math.min(50,w.row_count-after)&&Date.parse(page.expires_at)>Date.now());
   for(const row of page.rows){
    must(row.ordinal===rows+1&&typeof row.section==="string"&&row.data&&typeof row.data==="object"&&!Array.isArray(row.data));rows++;
    const redactedCheck=JSON.stringify(row.data);must(!redactedCheck.includes("V10-PEER-"+permit)&&!redactedCheck.includes(email(actors.observer)));
    if(row.section==="profile"){must(row.data.id===actors.owner.id);profile++;}
    if(row.section==="basic_dm_sent_messages"){must(row.data.body==="V10-OWN-"+permit);own++;}
    if(row.section==="account_scope_v10_receipt"){must(row.data.account_wide_complete===true&&row.data.original_media_included===false);account++;}
    if(row.section==="private_chat_scope_receipt"){must(row.data.dm_message_count===1&&row.data.dm_attachment_count===0&&row.data.original_media_included===false);chat++;}
   }
   must(page.next_after===(rows<w.row_count?rows:null));if(page.next_after===null)break;after=page.next_after;
  }
  must(rows===w.row_count&&profile===1&&own===1&&account===1&&chat===1);
  stage="signed cancel";const cancelled=await rpc(actors.owner,"cancel");must(cancelled?.state==="cancelled"&&cancelled.row_count===0);
  stage="disarm";must((await broker("disarm"))?.state==="disarmed");disarmed=true;
  stage="logout and rekey";await cleanup();
  stage="cleanup seal";must((await broker("finish"))?.state==="qualified");
  console.log("Signed isolated V10 owner-only qualification complete: exact own records, observer/anonymous denial, complete pagination, signed cancellation, disabled gate and source cleanup.");
 }catch{
  if(reserved&&!disarmed){try{await broker("disarm")}catch{}}
  try{await cleanup()}catch{}
  console.error("HOLD V10 qualification at "+stage+" ("+safeFailure+", HTTP "+safeStatus+"); independently verify disarm, actors and permit; no retry; no secrets or payload logged.");process.exitCode=1;
 }
}
await main();
