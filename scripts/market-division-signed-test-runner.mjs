// REVIEW ONLY: one signed isolated Market run, no real data or provider billing.
import {createClient} from "@supabase/supabase-js";
import {randomBytes} from "node:crypto";
const project="oibsppyngtbfaitlxlvl",origin="https://"+project+".supabase.co";
const permit=process.env.MARKET_QA_PERMIT??"",run=process.env.GITHUB_RUN_ID??"",revision=process.env.GITHUB_SHA??"",proof=process.env.OWNER_MARKET_QA_ONE_USE_PROOF??"";
const pk=process.env.OWNER_MARKET_QA_TEST_PUBLISHABLE_KEY??"",adminKey=process.env.OWNER_MARKET_QA_TEST_AUTH_ADMIN_KEY??"";
class SafeError extends Error{constructor(code){super(code);this.code=code;}}
function req(v,c){if(!v)throw new SafeError(c);}
function safe(r,c){req(!r?.error&&r?.data!==null&&r?.data!==undefined,c);return r.data;}
const uuid=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
req(process.env.GITHUB_EVENT_NAME==="workflow_dispatch"&&process.env.GITHUB_REF==="refs/heads/main"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.MARKET_QA_REVIEWED_REVISION===revision&&process.env.MARKET_QA_TEST_ORIGIN===origin&&uuid.test(permit)&&/^[0-9a-f]{40}$/.test(revision)&&/^\d{1,24}$/.test(run)&&/^[0-9a-f]{64}$/.test(proof),"scope");
function legacy(key,role){try{const p=JSON.parse(Buffer.from(key.split(".")[1],"base64url"));return key.split(".").length===3&&p.ref===project&&p.role===role}catch{return false}}
req((pk.startsWith("sb_publishable_")||legacy(pk,"anon"))&&(adminKey.startsWith("sb_secret_")||legacy(adminKey,"service_role"))&&pk!==adminKey,"keys");
const conf={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(input,init={})=>fetch(input,{...init,redirect:"error",signal:AbortSignal.any([...(init.signal?[init.signal]:[]),AbortSignal.timeout(12000)])})}};
const admin=createClient(origin,adminKey,conf),viewer=createClient(origin,pk,conf),recruiter=createClient(origin,pk,conf);
const slots=["viewer","mens","womens","unknown","recruiter"],creds=new Map();
const params={p_permit:permit,p_run:run,p_revision:revision,p_proof:proof};
const email=slot=>"market-qa-"+permit+"-"+slot+"@example.invalid";
let scopeAttempted=false,passed=false,stoppedEntitlementProof=false,revokedProof=false,fixtureIds=[];
const signAttempts=new Set(),tokens=new Map();
async function step(action,expected,extra={}){
 const v=safe(await admin.rpc("hc_market_qa_step",{...params,p_action:action,...extra}),"broker-"+action);
 req(v.permit===permit&&v.project===project&&v.run_id===run&&v.revision===revision&&(expected===null||v.state===expected),"receipt-"+action);return v;
}
async function sign(client,slot,userId){
 signAttempts.add(slot);
 const r=safe(await client.auth.signInWithPassword({email:email(slot),password:creds.get(slot)}),"sign-"+slot).session;
 req(r?.user.id===userId,"signed-id");
 const u=safe(await client.auth.getUser(r.access_token),"verified-account").user;
 const p=JSON.parse(Buffer.from(r.access_token.split(".")[1],"base64url"));
 req(u.id===userId&&u.email===email(slot)&&u.app_metadata?.market_qa_permit===permit&&u.app_metadata?.market_qa_slot===slot&&p.iss===origin+"/auth/v1"&&p.sub===userId&&p.role==="authenticated"&&uuid.test(p.session_id),"issuer-owner");
 tokens.set(slot,r.access_token);return r.access_token;
}
const discover=(division)=>({action:"discover_division",position:"",region:"",offset:0,division});
const jobs=(division)=>({action:"jobs_division",position:"",offset:0,division});
const legacyDiscover={action:"discover",position:"",region:"",offset:0};
const legacyJobs={action:"jobs",position:"",offset:0};
async function read(client,operation,code){const d=safe(await client.rpc("player_market_execute",{p_operation:operation}),code);req(Array.isArray(d),code);return d;}
async function deny(client,operation,code="42501"){const d=await client.rpc("player_market_execute",{p_operation:operation});req(d.error?.code===code,"denial-"+code);}
function exact(rows,key,expected){req(rows.length===expected.length&&new Set(rows.map(r=>r[key])).size===rows.length&&expected.every(id=>rows.some(r=>r[key]===id)),"row-set");}
try {
 scopeAttempted=true;const claim=await step("claim","claimed");req(claim.started===0&&claim.users.length===0&&Date.parse(claim.expires_at)>Date.now()+120000,"claim");
 for(let i=0;i<slots.length;i++){
  const slot=slots[i],g=await step("begin_create","claimed");req(g.started===i+1&&g.users.length===i,"create-order");
  const password=randomBytes(32).toString("base64url")+"Aa1!";creds.set(slot,password);
  const u=safe(await admin.auth.admin.createUser({email:email(slot),password,email_confirm:true,app_metadata:{market_qa_permit:permit,market_qa_slot:slot}}),"create-unconfirmed").user;
  req(uuid.test(u.id)&&u.email===email(slot)&&u.app_metadata?.market_qa_permit===permit&&u.app_metadata?.market_qa_slot===slot,"create-owner");
  const b=await step("bind","claimed",{p_user:u.id});req(b.users.length===i+1&&b.users[i]===u.id,"bind");
 }
 const s=await step("seed","seeded");fixtureIds=s.users;const [viewerId,men,women,unknown,recruiterId]=s.users;req(new Set(s.users).size===5&&s.users.every(id=>uuid.test(id))&&[s.men_job,s.women_job,s.men_team,s.women_team].every(id=>uuid.test(id)),"fixture");
 await sign(viewer,"viewer",viewerId);await sign(recruiter,"recruiter",recruiterId);
 const anonymous=createClient(origin,pk,conf);await deny(anonymous,legacyDiscover);
 const old=await read(viewer,legacyDiscover,"legacy-discover");exact(old,"player_id",[men,women,unknown]);req(old.every(x=>!Object.hasOwn(x,"division")),"legacy-shape");
 exact(await read(viewer,legacyJobs,"legacy-jobs"),"id",[s.men_job,s.women_job]);
 await deny(viewer,discover("all"));await step("enable","enabled");
 const all=await read(viewer,discover("all"),"all");exact(all,"player_id",[men,women,unknown]);req(all.find(x=>x.player_id===women)?.division==="womens"&&all.find(x=>x.player_id===men)?.division==="mens"&&all.find(x=>x.player_id===unknown)?.division===null,"classifications");
 exact(await read(viewer,discover("mens"),"mens"),"player_id",[men]);exact(await read(viewer,discover("womens"),"womens"),"player_id",[women]);
 exact(await read(viewer,jobs("all"),"job-all"),"id",[s.men_job,s.women_job]);exact(await read(viewer,jobs("womens"),"job-womens"),"id",[s.women_job]);exact(await read(viewer,jobs("mens"),"job-mens"),"id",[s.men_job]);
 exact(await read(recruiter,{action:"recruiter_teams"},"recruiter-teams"),"team_id",[s.men_team,s.women_team]);exact(await read(recruiter,{action:"recruiter_jobs",offset:0},"recruiter-jobs"),"id",[s.men_job,s.women_job]);
 await deny(viewer,discover("invalid"),"22023");await deny(viewer,{...discover("all"),actorId:recruiterId},"22023");
 await step("private","private");exact(await read(viewer,discover("womens"),"private-denial"),"player_id",[]);
 await step("blocked","blocked");exact(await read(viewer,discover("womens"),"blocked-denial"),"player_id",[]);
 await step("expired","expired");exact(await read(viewer,discover("womens"),"expired-denial"),"player_id",[]);
 await step("pro","pro");await deny(viewer,discover("all"));await step("free","free");await deny(viewer,discover("all"));await step("fan","fan");await deny(viewer,discover("all"));
 await step("check_quota","fan");
 passed=true;console.log("MARKET_QA_SIGNED_FILTERS_MEMBERSHIP_PRIVACY_PASSED");
}catch(e){console.log("MARKET_QA_FAILED_"+(e instanceof SafeError?e.code:"unexpected"));process.exitCode=1;}
finally {
 if(scopeAttempted){
  try{
   // Committed independent stop FIRST; no Auth/network recovery before stop receipt.
   const stop=await step("stop",null);req(stop.stopped===true&&stop.config_dark===true&&stop.entitlements_dark===true,"stop-not-proven");
   // Actual signed recruiter still holds its original token; stop must deny legacy reads before sign-out.
   if(passed){try{const denied=await recruiter.rpc("player_market_execute",{p_operation:legacyDiscover});stoppedEntitlementProof=denied.error?.code==="42501";}catch{stoppedEntitlementProof=false;}if(!stoppedEntitlementProof)console.log("MARKET_QA_STOP_ENTITLEMENT_DENIAL_UNCONFIRMED");}
   // Recover only a previously attempted exact synthetic sign-in if its response was lost.
   // Official global signOut requires actual signed access token, never fabricated claims.
   for(const slot of signAttempts){
    let token=tokens.get(slot);
    if(!token){
     req(creds.has(slot)&&fixtureIds.length===5,"ambiguous-signin-held");
     const client=slot==="viewer"?viewer:recruiter;
     token=await sign(client,slot,fixtureIds[slots.indexOf(slot)]);
    }
    const verified=safe(await admin.auth.getUser(token),"revoke-user").user;
    req(verified.id===fixtureIds[slots.indexOf(slot)]&&verified.email===email(slot)&&verified.app_metadata?.market_qa_permit===permit&&verified.app_metadata?.market_qa_slot===slot,"revoke-scope");
    const revoked=await admin.auth.admin.signOut(token,"global");
    req(!revoked.error,"signout-held");
   }

   // Broker enforces zero remaining fixture sessions before returning any Auth-deletion capability.
   const retired=await step("retire","retired");req(retired.stopped===true&&retired.config_dark===true&&retired.entitlements_dark===true&&retired.users.length===retired.started&&retired.users.every(id=>uuid.test(id))&&new Set(retired.users).size===retired.users.length,"retire-ids");
   revokedProof=true; // independently verified zero exact fixture Auth sessions by broker before permitting deletion
   for(const uid of retired.users){const del=await admin.auth.admin.deleteUser(uid,false);if(del.error)throw new SafeError("auth-delete-held");}
   const closed=await step("finish","closed");req(closed.config_dark===true&&closed.entitlements_dark===true&&closed.expiry_job_absent===true,"closed-stop");
   console.log("MARKET_QA_EXACT_RETIREMENT_VERIFIED");
  }catch(e){console.log("MARKET_QA_CLEANUP_HELD_"+(e instanceof SafeError?e.code:"unexpected"));process.exitCode=1;}
 }
 creds.clear();tokens.clear();
 if(!passed||!stoppedEntitlementProof||!revokedProof)process.exitCode=1;
}
