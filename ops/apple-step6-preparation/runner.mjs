#!/usr/bin/env node
import {randomBytes} from "node:crypto";
import {createClient} from "@supabase/supabase-js";
import {createCompletionEffects} from "../../lib/server/account-deletion-orchestrator.ts";
import {blockAndRevokeApprovedSessions} from "../../lib/server/account-deletion-cleanup.ts";
import {productionDeletionScope} from "../../lib/server/account-deletion-production-scope.ts";
import {runExactPreparation,POLICY} from "./engine.mjs";
const ORIGIN="https://oibsppyngtbfaitlxlvl.supabase.co",REF="oibsppyngtbfaitlxlvl";
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const env=process.env;
function held(){throw Error("Exact Step6 preparation held.");}
function keyMatches(key,role){
 try{
  if(typeof key!=="string"||key.length>8192)return false;
  const parts=key.split(".");
  if(parts.length!==3||!parts.every(x=>/^[A-Za-z0-9_-]+$/.test(x)&&Buffer.from(x,"base64url").toString("base64url")===x))return false;
  const h=JSON.parse(Buffer.from(parts[0],"base64url")),c=JSON.parse(Buffer.from(parts[1],"base64url")),now=Math.floor(Date.now()/1000);
  return h.alg==="HS256"&&h.typ==="JWT"&&Buffer.from(parts[2],"base64url").length===32&&c.iss==="supabase"&&c.ref===REF&&c.role===role
   &&Number.isSafeInteger(c.iat)&&c.iat<=now+5&&Number.isSafeInteger(c.exp)&&c.exp>now;
 }catch{return false;}
}
async function main(){
 const mode=env.D5_PREP_MODE,permit=env.D5_PREP_PERMIT,run=env.GITHUB_RUN_ID,revision=env.GITHUB_SHA;
 if(env.D5_PREP_ENABLED!=="true"||env.GITHUB_REPOSITORY_ID!=="1398296057"||env.GITHUB_ACTOR_ID!=="336123767"||
  env.GITHUB_EVENT_NAME!=="workflow_dispatch"||env.GITHUB_RUN_ATTEMPT!=="1"||env.GITHUB_REF!=="refs/heads/main"||
  !["intake","prepare"].includes(mode)||!UUID.test(permit??"")||!/^[1-9][0-9]{0,19}$/.test(run??"")||!/^[a-f0-9]{40}$/.test(revision??"")||
  env.NEXT_PUBLIC_SUPABASE_URL!==ORIGIN||env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF!==REF||env.ACCOUNT_DELETION_APPROVED_POLICY_VERSION!==POLICY||
  !keyMatches(env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY,"service_role"))held();
 // No provider credentials are allowed in the exact prep process. The
 // existing billing-evidence SDKs may use their own network transport.
 for(const k of ["STRIPE_SECRET_KEY","APPLE_IAP_KEY_ID","APPLE_IAP_ISSUER_ID","APPLE_IAP_PRIVATE_KEY","HOOPCHECK_PLAY_SERVICE_ACCOUNT_EMAIL","HOOPCHECK_PLAY_SERVICE_ACCOUNT_PRIVATE_KEY","MUX_TOKEN_ID","MUX_TOKEN_SECRET","ACCOUNT_DELETION_APPLE_PRIVATE_KEY","ACCOUNT_DELETION_APPLE_VAULT_ENCRYPTION_KEY"])
  if(env[k])held();
 if(env.APPLE_IAP_ENABLED==="true"||env.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED==="true")held();
 const requestId=env.D5_PREP_REQUEST,ownerId=env.D5_PREP_OWNER;
 if(mode==="intake"?!!requestId||!!ownerId:!UUID.test(requestId??"")||!UUID.test(ownerId??""))held();
 const exact={p_permit:permit,p_run:run,p_revision:revision},fetchRaw=globalThis.fetch;
 const rpcAllow=new Set(mode==="intake"?["apple_step6_prep_intake","record_verified_account_deletion_request"]:[
 "claim_exact_apple_step6_preparation","read_exact_apple_step6_preparation","assert_account_deletion_worker","checkpoint_account_deletion_worker",
 "verify_approved_deletion_account_frozen","freeze_approved_deletion_account","account_deletion_completion_action",
 "assert_deletion_frozen_session_step","verify_deletion_auth_login_block","verify_deletion_session_absence",
 "deletion_billing_inventory","deletion_billing_retention_preserve","deletion_billing_retention_proof"]);
 let actualFence=null,signedToken=null;
 globalThis.fetch=async(input,init={})=>{
  const u=new URL(typeof input==="string"||input instanceof URL?input:input.url);
  if(u.origin!==ORIGIN||u.username||u.password||u.hash)held();
  const method=(init.method??input?.method??"GET").toUpperCase();
  const rpc=u.pathname.match(/^\/rest\/v1\/rpc\/([a-z_0-9]+)$/);
  if(rpc){
   if(method!=="POST"||!rpcAllow.has(rpc[1]))held();
   if(rpc[1]==="record_verified_account_deletion_request"&&(!signedToken||new Headers(init.headers).get("authorization")!=="Bearer "+signedToken))held();
   if(mode==="prepare"){
    const body=JSON.parse(init.body??"{}");
    if(body.p_request!==requestId||body.p_owner!==ownerId)held();
    if(rpc[1]!=="claim_exact_apple_step6_preparation"&&body.p_fence!==actualFence)held();
    if(rpc[1]==="account_deletion_completion_action"&&!["capture_read","capture"].includes(body.p_action))held();
    if(rpc[1]==="checkpoint_account_deletion_worker"&&!["approve_scope","capture_completion_contact","freeze_account_writes","revoke_sessions","preserve_lawful_billing_records"].includes(body.p_step))held();
   }
  }else if(mode==="intake"){
   if(!([["POST","/auth/v1/admin/users"],["POST","/auth/v1/token"],["POST","/auth/v1/logout"]].some(([m,p])=>m===method&&p===u.pathname)))held();
  }else if(u.pathname!=="/auth/v1/admin/users/"+ownerId||!["GET","PUT"].includes(method))held();
  const response=await fetchRaw(input,{...init,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
  if(response.redirected||response.url&&new URL(response.url).origin!==ORIGIN)held();
  if(rpc?.[1]==="deletion_billing_inventory"&&response.ok){
   const x=await response.clone().json();const groups=["stripe","apple","play","ambassador"];
   if(!x||groups.some(k=>!x[k]||Object.values(x[k]).some(n=>n!==0)))held();
  }
  return response;
 };
 const client=key=>createClient(ORIGIN,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:(i,o)=>globalThis.fetch(i,o)}});
 const admin=client(env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY);
 const rpc=async(name,args)=>{const r=await admin.rpc(name,args);if(r.error)held();return r.data;};
 if(mode==="intake"){
  if(!keyMatches(env.D5_PREP_TEST_ANON_KEY,"anon"))held();
  const reserved=await rpc("apple_step6_prep_intake",{...exact,p_mode:"reserve",p_owner:null,p_request:null});
  const email="d5-step6-"+permit+"@example.invalid";
  if(reserved?.state!=="reserved"||reserved.email!==email)held();
  const password=randomBytes(32).toString("base64url")+"!Aa1";
  const created=await admin.auth.admin.createUser({email,password,email_confirm:true});
  if(created.error||!UUID.test(created.data.user?.id??"")||created.data.user.email!==email)held();
  const user=client(env.D5_PREP_TEST_ANON_KEY),signed=await user.auth.signInWithPassword({email,password});
  if(signed.error||signed.data.user?.id!==created.data.user.id||!signed.data.session?.access_token)held();
  signedToken=signed.data.session.access_token;
  const req=await user.rpc("record_verified_account_deletion_request",{p_confirm:"DELETE",p_mode:"as_soon_as_possible"});
  if(req.error||!Array.isArray(req.data)||req.data.length!==1||!UUID.test(req.data[0]?.request_id??"")||req.data[0].request_status!=="pending")held();
  const out=await user.auth.signOut({scope:"global"});signedToken=null;if(out.error)held();
  const seal=await rpc("apple_step6_prep_intake",{...exact,p_mode:"seal",p_owner:created.data.user.id,p_request:req.data[0].request_id});
  if(seal?.state!=="sealed"||seal.owner_id!==created.data.user.id||seal.request_id!==req.data[0].request_id)held();
  // Only opaque synthetic IDs, never email/password/session.
  console.log(JSON.stringify({state:"intake_sealed",permit,request_id:seal.request_id,owner_id:seal.owner_id}));return;
 }
 const scope=productionDeletionScope,bindings=l=>({p_request:l.requestId,p_owner:l.ownerId,p_fence:l.fence});
 if(env.ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED!=="true"||env.ACCOUNT_DELETION_WORKER_ENABLED!=="true"||env.ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED!=="true"||scope.policyVersion!==POLICY)held();
 const guard=async(l,frozen)=>{await scope.guards.assertLease(l);if(frozen)await scope.guards.assertFrozen(l);};
 const completion=createCompletionEffects(admin,scope.readUser,scope.completion,async()=>held(),l=>guard(l,false));
 const result=await runExactPreparation({
  scope:{requestId,ownerId},
  claim:async()=>{const c=await rpc("claim_exact_apple_step6_preparation",{...exact,p_request:requestId,p_owner:ownerId});actualFence=c?.fence;return c;},
  read:l=>rpc("read_exact_apple_step6_preparation",{...exact,...bindings(l)}),
  checkpoint:(l,step,receipt)=>rpc("checkpoint_account_deletion_worker",{...bindings(l),p_step:step,p_receipt:receipt}),
  effects:[scope.approveScope,completion.capture_completion_contact,scope.freezeAllWrites,l=>blockAndRevokeApprovedSessions(admin,l,scope.guards),scope.preserveBilling],
  guard,
 });
 console.log(JSON.stringify({...result,permit,request_id:requestId,owner_id:ownerId}));
}
try{await main();}catch{console.error("HOLD exact Step6 preparation");process.exitCode=1;}
