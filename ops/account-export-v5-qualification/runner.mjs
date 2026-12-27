// REVIEW ONLY. Single-use isolated signed V5 fixture. Not an activation workflow.
import {randomBytes,randomUUID} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
const REF="oibsppyngtbfaitlxlvl",ORIGIN="https://"+REF+".supabase.co",SCOPE="owned-records-v5-comment-checks";
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const e=process.env, check=x=>{if(!x)throw Error("Exact V5 qualification held");};
function keyMatches(key,role){
 try{
  const p=key.split("."),h=JSON.parse(Buffer.from(p[0],"base64url")),c=JSON.parse(Buffer.from(p[1],"base64url"));
  return p.length===3&&p.every(x=>/^[A-Za-z0-9_-]+$/.test(x))&&h.alg==="HS256"&&c.iss==="supabase"&&c.ref===REF&&c.role===role&&c.exp>Math.floor(Date.now()/1000);
 }catch{return false;}
}
async function main(){
 const permit=e.V5_QUALIFICATION_PERMIT,run=Number(e.GITHUB_RUN_ID),revision=e.GITHUB_SHA;
 check(e.V5_QUALIFICATION_ENABLED==="true"&&!(e.V5_QUALIFICATION_ORDINARY_ISOLATED_FLAG??"")&&!(e.V5_QUALIFICATION_ORDINARY_MEDIA_FLAG??"")&&e.GITHUB_REPOSITORY_ID==="1398296057"&&e.GITHUB_ACTOR_ID==="336123767"&&e.GITHUB_EVENT_NAME==="workflow_dispatch"&&e.GITHUB_RUN_ATTEMPT==="1"&&e.GITHUB_REF==="refs/heads/main"&&UUID.test(permit??"")&&Number.isSafeInteger(run)&&run>0&&/^[0-9a-f]{40}$/.test(revision??"")&&e.V5_QUALIFICATION_PROJECT_REF===REF&&e.NEXT_PUBLIC_SUPABASE_URL===ORIGIN);
 const serviceKey=e.ACCOUNT_EXPORT_PRIVATE_SERVICE_ROLE_KEY,anonKey=e.V5_QUALIFICATION_ANON_KEY;
 check(keyMatches(serviceKey,"service_role")&&keyMatches(anonKey,"anon"));
 for(const k of ["ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY","STRIPE_SECRET_KEY","APPLE_IAP_PRIVATE_KEY","MUX_TOKEN_ID","MUX_TOKEN_SECRET","ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED"])check(!e[k]||e[k]==="false");
 const fetchRaw=globalThis.fetch;
 let owner=null,session=null,job=null,token=null,wrong=null,reserved=false,qualified=false,created=false,loggedOut=false,rekeyed=false;
 const email="export-v5-"+permit+"@example.invalid";
 const guardedFetch=async(input,init={})=>{
  const u=new URL(typeof input==="string"||input instanceof URL?input:input.url),m=(init.method??input?.method??"GET").toUpperCase();
  check(u.origin===ORIGIN&&!u.username&&!u.password&&!u.hash);
  const auth=new Headers(init.headers).get("authorization"),body=init.body?JSON.parse(init.body):{};
  if(u.pathname==="/rest/v1/rpc/account_export_v5_qualification_once"){
   check(m==="POST"&&auth==="Bearer "+serviceKey&&body.p_permit===permit&&body.p_run===run&&body.p_revision===revision&&["reserve","bind","work","finish","abort"].includes(body.p_action));
   if(body.p_action==="reserve")check(!body.p_owner&&!body.p_session);else check(body.p_owner===owner&&body.p_session===session);
  }else if(u.pathname==="/rest/v1/rpc/account_export_job"){
   check(m==="POST"&&["request","status","download","cancel"].includes(body.p_action)&&body.p_after===0);
   check((token&&auth==="Bearer "+token&&body.p_job===job)||(body.p_action==="status"&&((token&&auth==="Bearer "+token&&body.p_job===wrong)||(auth==="Bearer "+anonKey&&body.p_job===job))));
  }else if(u.pathname==="/auth/v1/admin/users"){
   check(m==="POST"&&auth==="Bearer "+serviceKey&&!created&&body.email===email&&body.email_confirm===true&&typeof body.password==="string"&&!body.user_metadata&&!body.app_metadata);
  }else if(owner&&u.pathname==="/auth/v1/admin/users/"+owner){
   check(m==="PUT"&&auth==="Bearer "+serviceKey&&body.ban_duration==="8760h"&&typeof body.password==="string");
  }else if(u.pathname==="/auth/v1/token"){
   check(m==="POST"&&u.searchParams.get("grant_type")==="password"&&body.email===email);
  }else if(u.pathname==="/auth/v1/user"){
   check(m==="GET"&&token&&auth==="Bearer "+token);
  }else if(u.pathname==="/auth/v1/logout"){
   check(m==="POST"&&token&&auth==="Bearer "+token&&u.searchParams.get("scope")==="global");
  }else check(false);
  const response=await fetchRaw(input,{...init,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
  check(!response.redirected&&(!response.url||new URL(response.url).origin===ORIGIN));return response;
 };
 const client=key=>createClient(ORIGIN,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:guardedFetch}});
 const admin=client(serviceKey),user=client(anonKey),anonymous=client(anonKey);
 async function permitRpc(action){
  const {error,data}=await admin.rpc("account_export_v5_qualification_once",{p_permit:permit,p_run:run,p_revision:revision,p_action:action,p_owner:action==="reserve"?null:owner,p_session:action==="reserve"?null:session});
  check(!error&&data);return data;
 }
 async function ownerRpc(action,id=job){
  const r=await user.rpc("account_export_job",{p_action:action,p_job:id,p_after:0});
  return r;
 }
 async function cleanup(){
  if(token&&!loggedOut){const out=await user.auth.signOut({scope:"global"});check(!out.error);loggedOut=true;token=null;}
  if(created&&owner&&!rekeyed){const out=await admin.auth.admin.updateUserById(owner,{password:randomBytes(32).toString("base64url")+"!Aa1",ban_duration:"8760h"});check(!out.error&&out.data.user?.id===owner);rekeyed=true;}
 }
 try{
  const reserve=await permitRpc("reserve");check(reserve.state==="reserved"&&UUID.test(reserve.job_id??""));reserved=true;job=reserve.job_id;wrong=randomUUID();check(wrong!==job);
  let password=randomBytes(32).toString("base64url")+"!Aa1";
  const createdResult=await admin.auth.admin.createUser({email,password,email_confirm:true});
  check(!createdResult.error&&UUID.test(createdResult.data.user?.id??"")&&createdResult.data.user.email===email);
  owner=createdResult.data.user.id;created=true;
  const signed=await user.auth.signInWithPassword({email,password});password=null;
  check(!signed.error&&signed.data.user?.id===owner&&signed.data.session?.access_token);
  token=signed.data.session.access_token;
  const claims=JSON.parse(Buffer.from(token.split(".")[1],"base64url"));
  check(claims.sub===owner&&claims.role==="authenticated"&&claims.is_anonymous!==true&&!claims.client_id&&UUID.test(claims.session_id??""));session=claims.session_id;
  const verified=await user.auth.getUser(token);check(!verified.error&&verified.data.user?.id===owner);
  const bind=await permitRpc("bind");check(bind.state==="bound"&&bind.job_id===job);
  const rq=await ownerRpc("request");check(!rq.error&&rq.data?.id===job&&rq.data.scope===SCOPE&&rq.data.state==="queued"&&rq.data.complete===false);
  const w=await permitRpc("work");check(w.state==="worked"&&w.job_id===job&&w.row_count===2);
  const status=await ownerRpc("status");check(!status.error&&status.data?.id===job&&status.data.state==="ready"&&status.data.row_count===2&&status.data.scope===SCOPE&&status.data.complete===false);
  const dl=await ownerRpc("download");check(!dl.error&&dl.data?.id===job&&dl.data.scope===SCOPE&&dl.data.complete===false&&dl.data.row_count===2&&dl.data.rows?.length===2&&dl.data.next_after===null);
  const profile=dl.data.rows.find(r=>r.section==="profile"),receipt=dl.data.rows.find(r=>r.section==="chat_attachment_scope_receipt");
  check(profile?.data?.id===owner&&receipt?.data?.owned_dm_count===0&&receipt.data.owned_group_count===0&&receipt.data.attachment_metadata_complete===true&&receipt.data.original_media_included===false&&receipt.data.account_wide_complete===false);
  const negative=await ownerRpc("status",wrong);check(negative.error?.code==="42501");
  const unauth=await anonymous.rpc("account_export_job",{p_action:"status",p_job:job,p_after:0});check(!!unauth.error);
  const cancel=await ownerRpc("cancel");check(!cancel.error&&cancel.data?.state==="cancelled"&&cancel.data.row_count===0);
  await cleanup();
  const finish=await permitRpc("finish");check(finish.state==="qualified"&&finish.job_id===job&&finish.ready_ttl_checked===true);
  qualified=true;console.log("V5 isolated signed qualification complete: exact two rows, seven-day TTL, owner download, unknown-job/anonymous denial, signed cancellation and session cleanup.");
 }catch(error){
  try{await cleanup()}catch{}
  if(reserved&&!qualified){try{await permitRpc("abort")}catch{}}
  throw error;
 }
}
try{await main()}catch{console.error("HOLD exact isolated V5 qualification; reconcile the one-use permit and policy, no retry.");process.exitCode=1;}
