// REVIEW-ONLY owner operations signed QA harness. Never dispatch before exact Test-only broker install/review.
// Uses existing pinned @supabase/supabase-js 2.76.1, no provider or production credentials.
import {createClient} from "@supabase/supabase-js";
import {randomBytes,createHmac} from "node:crypto";
const ORIGIN="https://oibsppyngtbfaitlxlvl.supabase.co";
const PROJECT="oibsppyngtbfaitlxlvl";
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const SHA=/^[0-9a-f]{40}$/;
const RUN=/^\d{1,24}$/;
const permit=process.env.OWNER_QA_PERMIT_ID??"", run=process.env.GITHUB_RUN_ID??"", revision=process.env.GITHUB_SHA??"";
const require=(condition,code)=>{if(!condition)throw new SafeError(code);};
class SafeError extends Error {constructor(code){super(code);this.code=code;}}
function safe(value,code){if(value?.error||!value?.data)throw new SafeError(code);return value.data;}
const deadlineFetch=(input,init={})=>fetch(input,{...init,redirect:"error",signal:AbortSignal.any([...(init.signal?[init.signal]:[]),AbortSignal.timeout(12000)])});
const config={auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:deadlineFetch}};
const publicKey=process.env.OWNER_QA_TEST_PUBLISHABLE_KEY??"",adminKey=process.env.OWNER_QA_TEST_AUTH_ADMIN_KEY??"";
require(process.env.OWNER_QA_TEST_ORIGIN===ORIGIN&&process.env.OWNER_QA_EXPECTED_PROJECT===PROJECT&&process.env.GITHUB_EVENT_NAME==="workflow_dispatch"&&process.env.GITHUB_REF==="refs/heads/main"&&process.env.GITHUB_RUN_ATTEMPT==="1"&&process.env.OWNER_QA_REVIEWED_REVISION===revision&&UUID.test(permit)&&RUN.test(run)&&SHA.test(revision),"scope");
function legacyKey(key,role){try{const p=JSON.parse(Buffer.from(key.split(".")[1],"base64url").toString("utf8"));return key.split(".").length===3&&p.ref===PROJECT&&p.role===role;}catch{return false;}}
require(publicKey.startsWith("sb_publishable_")||legacyKey(publicKey,"anon"),"public-key");
require((adminKey.startsWith("sb_secret_")||legacyKey(adminKey,"service_role"))&&adminKey!==publicKey,"admin-key");
const admin=createClient(ORIGIN,adminKey,config),user=createClient(ORIGIN,publicKey,config);
const proofSecret=process.env.OWNER_QA_ONE_USE_PROOF??"";
require(/^[0-9a-f]{64}$/.test(proofSecret),"proof-format");
const args={p_permit_id:permit,p_run_id:run,p_revision:revision,p_proof:proofSecret};
const email="owner-qa-"+permit+"@example.invalid";
const marker="hoopcheck-owner-ops-qa:"+permit;
let claimAttempted=false,claimed=false,owner=null,identityAttempted=false,cleanupStarted=false,passed=false,signAttempted=false,password=null,signedToken=null,stopProof=false;
async function rpc(action,extra={},code=action){const result=safe(await admin.rpc("hc_owner_ops_qa_step",{...args,p_action:action,...extra}),code);require(result&&typeof result==="object"&&!Array.isArray(result),code);return result;}
function checkReceipt(row,state){require(row.permit_id===permit&&row.run_id===run&&row.revision===revision&&row.project_ref===PROJECT&&(state===null||row.state===state),"permit-receipt");return row;}
function totp(secret){
 require(typeof secret==="string"&&/^[A-Z2-7]{16,128}={0,8}$/i.test(secret),"totp-secret");
 const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567",bytes=[];let bits=0,acc=0;
 for(const c of secret.toUpperCase().replace(/=+$/,"")){acc=(acc<<5)|alphabet.indexOf(c);bits+=5;if(bits>=8){bytes.push((acc>>>(bits-8))&255);bits-=8;}}
 const key=Buffer.from(bytes),counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 const mac=createHmac("sha1",key).update(counter).digest(),off=mac[mac.length-1]&15;
 const value=(mac.readUInt32BE(off)&0x7fffffff)%1000000;key.fill(0);mac.fill(0);counter.fill(0);return String(value).padStart(6,"0");
}
async function readControls(){
 const notice=await user.from("hc_public_announcement").select("enabled,title,body,revision").eq("id",1);
 const runtime=await user.from("hc_runtime_controls").select("feed_publication_paused,fan_feed_publication_paused,revision").eq("id",1);
 require(!notice.error&&!runtime.error&&Array.isArray(notice.data)&&Array.isArray(runtime.data)&&runtime.data.length===1,"read");
 return {notice:notice.data,runtime:runtime.data[0]};
}
async function signedOwner(level){
 const s=safe(await user.auth.getSession(),"session").session;
 require(s&&s.user.id===owner,"session-owner");signedToken=s.access_token;
 const verified=safe(await user.auth.getUser(s.access_token),"verified-user").user;
 require(verified?.id===owner&&verified.email===email&&verified.email_confirmed_at&&verified.app_metadata?.owner_qa_permit===permit,"identity");
 const assurance=safe(await user.auth.mfa.getAuthenticatorAssuranceLevel(),"assurance");
 require(assurance.currentLevel===level,"assurance-level");
 const [a,b,c]=await Promise.all([user.rpc("confirm_active_account_session"),user.rpc("get_current_user_admin_role"),user.rpc("is_approved_claim_owner")]);
 require(!a.error&&!b.error&&!c.error&&a.data===true&&b.data==="admin"&&c.data===true,"owner-scope");
}
try {
 claimAttempted=true;
 const c=checkReceipt(await rpc("claim"),"claimed");
 require(c.email===email&&c.marker===marker&&Date.parse(c.expires_at)>Date.now()+120000&&c.controls_default_dark===true&&Number.isSafeInteger(c.expiry_job_id)&&c.expiry_job_id>0,"claim-ready");
 claimed=true;
 // This is the only create attempt. Never generate-link/invite/send email or retry a lost create.
 password=randomBytes(32).toString("base64url")+"Aa1!";
 identityAttempted=true;
 const created=safe(await admin.auth.admin.createUser({email,password,email_confirm:true,app_metadata:{owner_qa_permit:permit,owner_qa_marker:marker}}),"create-unconfirmed").user;
 require(created&&UUID.test(created.id)&&created.email===email&&created.app_metadata?.owner_qa_permit===permit,"create-identity");
 owner=created.id;
 const b=checkReceipt(await rpc("bind",{p_user_id:owner}),"bound");
 require(b.user_id===owner,"bind-owner");
 signAttempted=true;
 const first=safe(await user.auth.signInWithPassword({email,password}),"password-session").session;
 require(first?.user.id===owner,"signed-owner");signedToken=first.access_token;
 await signedOwner("aal1");
 const low=await readControls();require(low.notice.length===0&&low.runtime.feed_publication_paused===false&&low.runtime.fan_feed_publication_paused===false,"aal1-default");
 // Attempt same revision only; AAL1 should have no writable row. No setting changes.
 const lowWrite=await user.from("hc_runtime_controls").update({revision:low.runtime.revision}).eq("id",1).eq("revision",low.runtime.revision).select("revision");
 require(!lowWrite.error&&Array.isArray(lowWrite.data)&&lowWrite.data.length===0,"aal1-denial");
 const enrollment=safe(await user.auth.mfa.enroll({factorType:"totp",friendlyName:"Disposable owner QA"}),"mfa-enroll");
 require(UUID.test(enrollment.id)&&enrollment.totp?.secret,"mfa-enrollment");
 const challenge=safe(await user.auth.mfa.challenge({factorId:enrollment.id}),"mfa-challenge");
 require(UUID.test(challenge.id),"mfa-challenge-id");
 safe(await user.auth.mfa.verify({factorId:enrollment.id,challengeId:challenge.id,code:totp(enrollment.totp.secret)}),"mfa-verify");
 await signedOwner("aal2");
 const high=await readControls();
 require(high.notice.length===1&&high.notice[0].enabled===false&&high.notice[0].title===""&&high.notice[0].body===""&&high.runtime.feed_publication_paused===false&&high.runtime.fan_feed_publication_paused===false,"aal2-default");
 // Correct owner reaches the exact revision trigger and is rejected; no real change or audit row.
 for(const [table,rev] of [["hc_public_announcement",high.notice[0].revision],["hc_runtime_controls",high.runtime.revision]]){
   const invalid=await user.from(table).update({revision:rev}).eq("id",1).eq("revision",rev).select("revision");
   require(invalid.error?.code==="40001","aal2-stale-revision");
 }
 const after=await readControls();require(JSON.stringify(after)===JSON.stringify(high),"controls-unchanged");
 const proof=checkReceipt(safe(await user.rpc("hc_owner_ops_qa_step",{...args,p_action:"verified",p_user_id:owner}),"signed-verified"),"verified");
 require(proof.user_id===owner&&proof.controls_unchanged===true&&proof.audit_unchanged===true,"audit-unchanged");
 passed=true;
 console.log("OWNER_QA_AAL1_DENIED_AAL2_VERIFIED_NO_CONTROL_CHANGE");
} catch(error) {
 console.log("OWNER_QA_FAILED_"+(error instanceof SafeError?error.code:"unexpected"));
 process.exitCode=1;
} finally {
 // Committed stop removes exact temporary roles before any Auth network recovery.
 if(claimAttempted||claimed||identityAttempted){
  try{
   const stopped=checkReceipt(await rpc("stop",{},"stop"),null);
   require(stopped.stopped===true&&stopped.roles_removed===true&&stopped.controls_unchanged===true,"stop-not-proven");
   if(passed){
    try{
     const [a,b,c]=await Promise.all([user.rpc("confirm_active_account_session"),user.rpc("get_current_user_admin_role"),user.rpc("is_approved_claim_owner")]);
     stopProof=!a.error&&!b.error&&!c.error&&a.data===false&&b.data===null&&c.data===false;
    }catch{stopProof=false;}
    if(!stopProof)console.log("OWNER_QA_SIGNED_STOP_DENIAL_UNCONFIRMED");
   }
   if(signAttempted){
    // Reconcile an ambiguous sign-in response only for the already bound disposable UID.
    let verified=null;
    if(signedToken){const prior=await admin.auth.getUser(signedToken);if(!prior.error)verified=prior.data?.user;}
    if(!verified){
     require(owner&&password,"signin-recovery-held");
     const fresh=safe(await user.auth.signInWithPassword({email,password}),"signin-recovery").session;
     require(fresh?.user.id===owner,"signin-recovery-owner");signedToken=fresh.access_token;
     verified=safe(await admin.auth.getUser(signedToken),"revoke-verified").user;
    }
    require(verified.id===owner&&verified.email===email&&verified.app_metadata?.owner_qa_permit===permit&&verified.app_metadata?.owner_qa_marker===marker,"revoke-owner");
    const revoked=await admin.auth.admin.signOut(signedToken,"global");require(!revoked.error,"revoke-held");
   }
   const cleanup=checkReceipt(await rpc("prepare_cleanup",{},"cleanup-prepare"),"retired_roles");
   cleanupStarted=true;
   require(cleanup.stopped===true&&cleanup.roles_removed===true&&cleanup.controls_unchanged===true&&UUID.test(cleanup.user_id)&&cleanup.email===email&&cleanup.marker===marker&&(!owner||cleanup.user_id===owner),"cleanup-scope");
   // Broker independently confirmed zero fixture Auth sessions and business/storage references.
   const gone=await admin.auth.admin.deleteUser(cleanup.user_id,false);require(!gone.error,"auth-delete-held");
   const receipt=checkReceipt(await rpc("finish",{},"cleanup-finish"),"closed");
   require(receipt.identity_absent===true&&receipt.roles_absent===true&&receipt.session_absent===true&&receipt.controls_unchanged===true&&receipt.expiry_job_absent===true,"cleanup-absence");
   console.log("OWNER_QA_EXACT_RETIREMENT_VERIFIED");
  }catch(error){console.log("OWNER_QA_CLEANUP_HELD_"+(error instanceof SafeError?error.code:"unexpected"));process.exitCode=1;}
 }
 password=null;signedToken=null;
 if(!passed||!stopProof||!cleanupStarted)process.exitCode=1;
}
