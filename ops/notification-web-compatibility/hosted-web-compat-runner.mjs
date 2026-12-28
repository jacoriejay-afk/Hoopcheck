// Protected one-request web compatibility proof only. No DM2 requalification,
// no provider, no deployment, no native update; actual browser CORS required.
import {createClient} from "@supabase/supabase-js";
import {createHash} from "node:crypto";
import {exactReviewAdmission} from "../notification-signed-qualification/runner-review.mjs";
import {composeScopeReview} from "../notification-signed-qualification/scope-review.mjs";
import {isolatedKeys,createWebCompatibilityAdapter} from "./compat-adapter.mjs";
import {openCompatibilityBrowser} from "./browser-host.mjs";
const PROJECT="oibsppyngtbfaitlxlvl",ORIGIN="https://"+PROJECT+".supabase.co",UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const hold=x=>{if(!x)throw Error("web compatibility held");};
const exact=(r,i,state)=>r?.project===i.project&&r.permit===i.permit&&r.run===i.run&&r.revision===i.revision&&r.state===state;
async function signedSource(anon,a,name,payload,expiresAt){
 hold(Date.parse(expiresAt)>Date.now()&&["hoop_dm_open","hoop_dm_send"].includes(name)&&UUID.test(a.owner)&&UUID.test(a.session));
 const c=JSON.parse(Buffer.from(a.accessToken.split(".")[1],"base64url").toString("utf8"));hold(c.iss===ORIGIN+"/auth/v1"&&c.sub===a.owner&&c.session_id===a.session&&c.role==="authenticated"&&c.aal==="aal2"&&c.exp*1000>Date.now());
 const res=await fetch(ORIGIN+"/rest/v1/rpc/"+name,{method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000),headers:{apikey:anon,Authorization:"Bearer "+a.accessToken,"Content-Type":"application/json"},body:JSON.stringify(payload)});hold(res.ok&&!res.redirected&&new URL(res.url).origin===ORIGIN);return res.json();
}
async function run(env){
 const {anon}=isolatedKeys(env);
 const identity=exactReviewAdmission({env,permit:env.HC_NOTIFICATION_PERMIT,expiresAt:env.HC_NOTIFICATION_EXPIRES_AT,anonKey:anon});
 const adapter=createWebCompatibilityAdapter({env,createClient});
 // Real installed browser preflight occurs before any reservation or fixture.
 const browser=await openCompatibilityBrowser();
 let reserved=false,passed=false,cleanup=false;
 try{
  const r=await adapter.reserve(identity);hold(exact(r,identity,"reserved")&&r.expiresAt===identity.expiresAt&&r.reviewVerified&&r.producerFencePresent&&r.allNoticeGatesDark&&r.dm2OsOff&&r.groupsOff);
  hold(Array.isArray(r.messageIds)&&r.messageIds.length===1&&UUID.test(r.messageIds[0]));reserved=true;
  const message=r.messageIds[0],p=await adapter.provision(identity);hold(exact(p,identity,"provisioned")&&p.actors.length===3);
  const by=Object.fromEntries(p.actors.map(a=>[a.slot,a]));hold(["A","B","C"].every(s=>UUID.test(by[s]?.owner??"")&&UUID.test(by[s]?.session??"")&&typeof by[s].accessToken==="string")&&new Set(p.actors.map(a=>a.owner)).size===3&&new Set(p.actors.map(a=>a.session)).size===3);
  const opened=await signedSource(anon,by.A,"hoop_dm_open",{p_member_id:by.B.owner},identity.expiresAt);hold(opened.kind==="direct"&&opened.status==="pending"&&opened.route==="request"&&opened.member_id===by.B.owner&&UUID.test(opened.conversation_id));const conversation=opened.conversation_id;
  const bound=await adapter.bindConversation(identity,{conversation,actor:by.A.owner,recipient:by.B.owner});hold(exact(bound,identity,"bound")&&bound.conversation===conversation&&bound.actor===by.A.owner&&bound.recipient===by.B.owner);
  const manifest={project:PROJECT,permit:identity.permit,expiresAt:identity.expiresAt,actors:p.actors.map(({slot,owner,session})=>({slot,owner,session})),notices:[{owner:by.B.owner,id:message,target:conversation,type:"dm2_request"}]};
  const scopeSha256=createHash("sha256").update(composeScopeReview(manifest)).digest("hex"),armed=await adapter.arm(identity,{scopeSha256});hold(exact(armed,identity,"armed")&&armed.scopeSha256===scopeSha256&&armed.dm2InAppOnly&&armed.unrelatedDm2NoticeSuppressed&&armed.dm2OsOff&&armed.groupsOff);
  const sent=await signedSource(anon,by.A,"hoop_dm_send",{p_conversation_id:conversation,p_message_id:message,p_body:"NOTIFICATION-SYNTHETIC",p_reply_to_id:null},identity.expiresAt);hold(sent.id===message&&sent.conversation_id===conversation&&sent.sender_id===by.A.owner&&sent.body==="NOTIFICATION-SYNTHETIC"&&sent.reply_to_id===null);
  const physical=await adapter.physical(identity,{message});hold(exact(physical,identity,"physical")&&physical.message===message&&physical.sourcePresent===true&&physical.noticePresent===true);
  hold(Date.parse(identity.expiresAt)>Date.now());
  const result=await browser.probe({anon,actors:p.actors,message,conversation});hold(result.state==="actual_browser_cors_header_recipient_badge_mark_pass");
  const receipt=await adapter.browserProof(identity,{message,receipt:result.state});hold(exact(receipt,identity,"browser_proved")&&receipt.message===message);passed=true;
 }catch{/* No raw failed response or credentials. */}
 finally{
  try{await browser.close();}catch{passed=false;}
  if(reserved){try{const r=await adapter.cleanup(identity);cleanup=exact(r,identity,"sealed")&&r.allGatesDark===true&&r.originalPoliciesAndAclRestored===true&&r.exactSourcesAndNoticesAbsent===true&&r.syntheticSessionsRevoked===true&&r.temporaryPrivilegesAbsent===true&&r.noActiveLeases===true&&(!passed||r.physicalProofComplete===true);}catch{}}
 }
 return !reserved?"held_reserve_reconcile":!cleanup?"held_cleanup_reconcile":passed?"web_compatibility_signed_browser_pass_cleanup_sealed":"held_browser_proof_cleanup_sealed";
}
try{const state=await run(process.env);console.log("isolated web compatibility:",state);if(state!=="web_compatibility_signed_browser_pass_cleanup_sealed")process.exitCode=1;}catch{console.error("isolated web compatibility: held_admission_or_browser_preflight");process.exitCode=1;}
