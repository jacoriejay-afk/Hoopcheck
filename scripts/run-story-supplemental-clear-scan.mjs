// Ops runner for the Stories clear adapter (Dec 24, 2026 owner
// authorization). One explicitly identified job per invocation; no
// scheduler, no loop, no retry of an unconfirmed acknowledgement.
//
// What it does, in order:
//   1. Resolves the pinned worker target (isolated by default;
//      production target is refused unconditionally in this runner,
//      via resolveStoryWorkerTarget — the same pin as every Story worker).
//   2. Reads an existing exact independently issued permit+scan under the
//      distinct no-login Story clear role. It never creates or replaces a claim.
//   3. Builds the broker over separate logical channels but physically
//      binds every SQL call to one distinct NOLOGIN clear role. No legacy
//      role membership, claim, caption or direct finish privilege.
//   4. Runs runStorySupplementalClearWorker: atomic shared egress budget
//      + one-use begin before exact Storage bytes,
//      permit-bound OpenAI omni-moderation review of the full frame set
//      (+ complete transcript where one is supplied), stop, then the
//      finish — `clear` only on the complete coverage set, otherwise
//      the capped held/flagged finish, exactly as before this adapter
//      existed.
//
// Transcript source: NONE is wired in this runner. No production
// transcript source for Story media exists in the repository today (the
// Mux generated-caption leg serves Mux-ingested assets only), so
// readTranscript returns null and every audio-bearing Story is held by
// the adapter — fail-closed, by design. Wiring a transcript source is
// an activation-time integration; it changes only readTranscript.
//
// Required environment (see
// ~/workspace/hoopcheck/story-clear-adapter-activation-2026-12-24.md):
//   HOOPCHECK_STORY_CLEAR_SCAN_ENABLED=true
//   HOOPCHECK_STORY_CLEAR_SCAN_DB_URL   (dedicated isolated login only; protected Test secret)
//   NEXT_PUBLIC_SUPABASE_URL + the target pin variables consumed by
//     resolveStoryWorkerTarget
//   SUPABASE_SERVICE_ROLE_KEY           (exact-byte Storage reads only)
//   OPENAI_API_KEY                      (the house moderation key)
// Usage: node scripts/run-story-supplemental-clear-scan.mjs <jobId> <permitId> [maxRequests]
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
import {inspectVideoBytes,resolveStoryWorkerTarget} from "./run-story-video-inspection.mjs";
import {isolatedWorkerBindingMatches} from "../lib/server/isolated-worker-project.mjs";
import {fetchScanMedia} from "./run-story-video-machine-scan.mjs";
import {extractStoryReviewFrames} from "../lib/hoopfeed/story-supplemental-review.mjs";
import {STORY_SUPPLEMENTAL_NATIVE_SQL as sql} from "../lib/hoopfeed/story-supplemental-native-broker.mjs";
import {createStorySupplementalClearBroker} from "../lib/hoopfeed/story-supplemental-clear-broker.mjs";
import {runStorySupplementalClearWorker} from "../lib/hoopfeed/story-supplemental-clear-worker.mjs";
import {STORY_CLEAR_ADMISSION_SQL,readExistingStoryClearAdmission} from "../lib/hoopfeed/story-supplemental-clear-admission.mjs";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const ROLE_SQL=Object.freeze({
 hoopcheck_story_supplemental_executor:Object.freeze([sql.begin,sql.check,sql.reserve,sql.settle]),
 hoopcheck_story_supplemental_stopper:Object.freeze([sql.stop]),
 hoopcheck_story_machine_moderator:Object.freeze([sql.finish])
});
// Hosted login intentionally NOT provisioned. Supabase Connect confirms this
// exact shared session pooler for the isolated project (free IPv4). The
// project-qualified username routes Supavisor; PostgreSQL must still report
// the bare, dedicated login below. No direct/transaction/production fallback.
export const STORY_CLEAR_DB_ROLE="hoopcheck_story_clear_scan_executor";
export const STORY_CLEAR_DB_LOGIN="hoopcheck_story_clear_scan_login";
const STORY_CLEAR_TEST_REF="oibsppyngtbfaitlxlvl";
const STORY_CLEAR_POOLER_HOST="aws-1-ap-northeast-2.pooler.supabase.com";
export function validateStoryClearDbUrl(value,ref){
 const denied=()=>Error("Unapproved dedicated Story clear database.");
 let url;
 try {url=new URL(value??"");decodeURIComponent(url.password);} catch {throw denied();}
 if(ref!==STORY_CLEAR_TEST_REF||!["postgres:","postgresql:"].includes(url.protocol)||url.hostname!==STORY_CLEAR_POOLER_HOST||
  url.port!=="5432"||url.pathname!=="/postgres"||url.search||url.hash||url.username!==STORY_CLEAR_DB_LOGIN+"."+ref||!url.password)
  throw denied();
 return url;
}
export function storyClearConnectionOptions(value,ref){
 const url=validateStoryClearDbUrl(value,ref);
 // Official Supabase Root 2021 CA. Postgres.js passes these options to TLS;
 // explicit SNI and rejectUnauthorized preserve host/name and chain checks.
 const ca=readFileSync(new URL("./certs/supabase-prod-ca-2021.crt",import.meta.url),"utf8");
 return {host:url.hostname,port:5432,database:"postgres",user:url.username,password:decodeURIComponent(url.password),
  ssl:{ca,servername:STORY_CLEAR_POOLER_HOST,rejectUnauthorized:true},max:1,prepare:false,connect_timeout:5,idle_timeout:10};
}
// The old strings are local protocol selectors only; none reaches the DB.
const names=Object.freeze({
 [STORY_CLEAR_ADMISSION_SQL]:"read_clear_scan_admission",[sql.begin]:"begin_clear_scan_budgeted",
 [sql.check]:"check_clear_scan",[sql.reserve]:"reserve_clear_scan_request",
 [sql.settle]:"settle_clear_scan_request",[sql.stop]:"stop_clear_scan_attempt",[sql.finish]:"finish_clear_scan_receipt"
});
export function bindStoryClearRoleStatement(role,statement,params,pin){
 const allowed=pin===null?(role==="hoopcheck_story_supplemental_executor"?[STORY_CLEAR_ADMISSION_SQL]:[]):ROLE_SQL[role];
 if(!allowed?.includes(statement)||!Object.hasOwn(names,statement)||!Array.isArray(params))return null;
 if(pin!==null&&statement===sql.check)params=[...params,pin.permit_id];
 if(pin!==null&&statement===sql.finish)params=[...params,pin.permit_id,pin.source_sha256];
 const args=statement===STORY_CLEAR_ADMISSION_SQL?["uuid","uuid"]:statement===sql.begin||statement===sql.stop?["uuid","uuid","uuid","text"]:
  statement===sql.check?["uuid","uuid","uuid","text","text","text","uuid"]:
  statement===sql.reserve?["uuid","uuid","uuid","text","integer","text","text"]:
  statement===sql.settle?["uuid","uuid","uuid","text","integer","text","text","text","text"]:
  statement===sql.finish?["uuid","uuid","uuid","text","text","text","text","text","uuid","text"]:null;
 if(!args||params.length!==args.length)return null;
 return Object.freeze({statement:"select hoopcheck_story_inspection."+names[statement]+"("+args.map((t,i)=>"$"+(i+1)+"::"+t).join(",")+") as "+(statement===STORY_CLEAR_ADMISSION_SQL?"admission":"accepted"),params});
}
export const STORY_CLEAR_LOGIN_CHECK_SQL=`SELECT session_user AS login_role,current_user AS effective_role,
 (r.rolcanlogin AND NOT r.rolinherit AND NOT r.rolsuper AND NOT r.rolcreaterole AND NOT r.rolcreatedb AND NOT r.rolbypassrls AND NOT r.rolreplication) AS limited_login,
 ((SELECT count(*) FROM pg_auth_members m WHERE m.member=r.oid)=1 AND EXISTS(
   SELECT FROM pg_auth_members m JOIN pg_roles granted ON granted.oid=m.roleid
   WHERE m.member=r.oid AND granted.rolname='hoopcheck_story_clear_scan_executor' AND m.set_option AND NOT m.inherit_option AND NOT m.admin_option
   AND NOT granted.rolcanlogin AND NOT granted.rolinherit AND NOT granted.rolsuper AND NOT granted.rolcreaterole AND NOT granted.rolcreatedb AND NOT granted.rolbypassrls AND NOT granted.rolreplication
   AND NOT EXISTS(SELECT FROM pg_auth_members nested WHERE nested.member=granted.oid))) AS exact_membership
  , (NOT EXISTS(SELECT FROM pg_namespace n WHERE n.nspname='hoopcheck_story_inspection' AND has_schema_privilege(r.oid,n.oid,'USAGE')) AND
 NOT EXISTS(SELECT FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='hoopcheck_story_inspection' AND p.proname IN ('claim_machine_story_scan','reserve_supplemental_caption','finish_machine_story_scan','begin_supplemental_attempt','begin_clear_scan_internal','finish_clear_scan_receipt') AND has_function_privilege(r.oid,p.oid,'EXECUTE'))) AS no_direct_privileges
 FROM pg_roles r WHERE r.rolname=session_user`;
function createRoleChannels(dbUrl,ref,pin){
 const options=storyClearConnectionOptions(dbUrl,ref);
 async function withRole(fn){
  const {default:postgres}=await import("postgres");
  const conn=postgres(options);
  try{
   return await conn.begin(async tx=>{
    await tx.unsafe("SET LOCAL statement_timeout = '20s'");
    const login=await tx.unsafe(STORY_CLEAR_LOGIN_CHECK_SQL);
    if(login.length!==1||login[0].login_role!==STORY_CLEAR_DB_LOGIN||login[0].effective_role!==STORY_CLEAR_DB_LOGIN||login[0].limited_login!==true||login[0].exact_membership!==true||login[0].no_direct_privileges!==true)
     throw Error("Unapproved clear login grants.");
    await tx.unsafe("SET LOCAL ROLE "+STORY_CLEAR_DB_ROLE);
    const r=await tx.unsafe("SELECT current_user AS effective_role");
    if(r.length!==1||r[0].effective_role!==STORY_CLEAR_DB_ROLE)throw Error("Role not effective.");
    return fn(tx);
   });
  }finally{await conn.end({timeout:5}).catch(()=>{});}
 }
 const query=role=>async(statement,params)=>{
  const bound=bindStoryClearRoleStatement(role,statement,params,pin);
  if(!bound)return {rows:[{accepted:false}]};
  return {rows:await withRole(tx=>tx.unsafe(bound.statement,bound.params))};
 };
 return {
  executorQuery:query("hoopcheck_story_supplemental_executor"),
  stopperQuery:query("hoopcheck_story_supplemental_stopper"),
  machineQuery:query("hoopcheck_story_machine_moderator"),
  assertRoleBinding:async(role,identity)=>{
   if(!pin||!Object.hasOwn(ROLE_SQL,role)||!identity)return false;
   const grace=role==="hoopcheck_story_supplemental_stopper"?300000:0;
   return ["permit_id","job_id","scan_id","fence","video_sha256","thumbnail_sha256","source_sha256"].every(k=>identity[k]===pin[k])&&Date.now()<Date.parse(pin.expires_at)+grace;
  }
 };
}
async function main(){
 if(process.env.HOOPCHECK_STORY_CLEAR_SCAN_ENABLED!=="true"){console.log("story_clear_scan: disabled");return;}
 try{
  const target=resolveStoryWorkerTarget(process.env);
  // Supplemental production clear remains held. The dedicated production
  // credential is preparation only, not approval to use the legacy runner.
  // Refuse before reading scan credentials, opening SQL, or any provider I/O.
  if(target.mode!=="isolated"){console.log("story_clear_scan: held (isolated only)");return;}
  const [job,permitId,maxRaw]=process.argv.slice(2);
  const maxRequests=maxRaw===undefined||maxRaw===""?undefined:Number(maxRaw);
  const apiKey=process.env.OPENAI_API_KEY,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(typeof job!=="string"||!uuid.test(job)||typeof permitId!=="string"||!uuid.test(permitId)||(maxRequests!==undefined&&(!Number.isSafeInteger(maxRequests)||maxRequests<1||maxRequests>481))||
   typeof apiKey!=="string"||!apiKey||apiKey.length>512||/\s/.test(apiKey)||!key)throw Error("Invalid clear scan request.");
  if(!isolatedWorkerBindingMatches(target.origin,target.ref,key))throw Error("Unapproved clear scan project key.");
  const channels=createRoleChannels(process.env.HOOPCHECK_STORY_CLEAR_SCAN_DB_URL,target.ref,null);
  const admission=await readExistingStoryClearAdmission({job,permitId,requested:maxRequests,query:channels.executorQuery});
  if(!admission){console.log("story_clear_scan: held (no current independently issued silent scan permit)");return;}
  const {claim,identity,pin,approval}=admission;
  const bound=createRoleChannels(process.env.HOOPCHECK_STORY_CLEAR_SCAN_DB_URL,target.ref,pin);
  const broker=createStorySupplementalClearBroker({identity,executorQuery:bound.executorQuery,stopperQuery:bound.stopperQuery,machineQuery:bound.machineQuery,
   readExact:async c=>fetchScanMedia(target.origin,key,c),
   readTranscript:async()=>null,
   assertRoleBinding:bound.assertRoleBinding});
  const result=await runStorySupplementalClearWorker({claim,approval,broker,reviewTransport:fetch,apiKey,inspect:inspectVideoBytes,extract:extractStoryReviewFrames});
  console.log("story_clear_scan: "+result.state);
 }catch{console.error("story_clear_scan: unavailable");process.exitCode=1;}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();
