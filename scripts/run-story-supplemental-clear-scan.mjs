// Ops runner for the Stories clear adapter (Dec 24, 2026 owner
// authorization). One explicitly identified job per invocation; no
// scheduler, no loop, no retry of an unconfirmed acknowledgement.
//
// What it does, in order:
//   1. Resolves the pinned worker target (isolated by default;
//      production target is refused unconditionally in this runner,
//      via resolveStoryWorkerTarget — the same pin as every Story worker).
//   2. Reads an existing exact independently issued permit+scan under the
//      supplemental executor role. It never creates or replaces a claim.
//   3. Builds the clear broker over three role-bound direct-Postgres
//      channels (supplemental executor / stopper / machine moderator),
//      each transaction re-verifying its effective role and restricted
//      to its exact statement allowlist.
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
//   HOOPCHECK_STORY_CLEAR_SCAN_DB_URL   (db.<ref>.supabase.co, target ref)
//   NEXT_PUBLIC_SUPABASE_URL + the target pin variables consumed by
//     resolveStoryWorkerTarget
//   SUPABASE_SERVICE_ROLE_KEY           (exact-byte Storage reads only)
//   OPENAI_API_KEY                      (the house moderation key)
// Usage: node scripts/run-story-supplemental-clear-scan.mjs <jobId> <permitId> [maxRequests]
import {pathToFileURL} from "node:url";
import {inspectVideoBytes,resolveStoryWorkerTarget,storyWorkerKeyMatches} from "./run-story-video-inspection.mjs";
import {fetchScanMedia,validateMachineScanDbUrl} from "./run-story-video-machine-scan.mjs";
import {extractStoryReviewFrames} from "../lib/hoopfeed/story-supplemental-review.mjs";
import {STORY_SUPPLEMENTAL_NATIVE_SQL as sql} from "../lib/hoopfeed/story-supplemental-native-broker.mjs";
import {createStorySupplementalClearBroker} from "../lib/hoopfeed/story-supplemental-clear-broker.mjs";
import {runStorySupplementalClearWorker} from "../lib/hoopfeed/story-supplemental-clear-worker.mjs";
import {STORY_CLEAR_ADMISSION_SQL,STORY_CLEAR_BUDGET_BEGIN_SQL,readExistingStoryClearAdmission} from "../lib/hoopfeed/story-supplemental-clear-admission.mjs";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const ROLE_SQL=Object.freeze({
 hoopcheck_story_supplemental_executor:Object.freeze([sql.begin,sql.check,sql.reserve,sql.settle]),
 hoopcheck_story_supplemental_stopper:Object.freeze([sql.stop]),
 hoopcheck_story_machine_moderator:Object.freeze([sql.finish])
});
function createRoleChannels(dbUrl,ref,pin){
 const url=validateMachineScanDbUrl(dbUrl,ref);
 async function withRole(role,fn){
  const {default:postgres}=await import("postgres");
  const conn=postgres({host:url.hostname,port:5432,database:"postgres",user:"postgres",password:decodeURIComponent(url.password),ssl:"verify-full",max:1,prepare:false,connect_timeout:5,idle_timeout:10});
  try{
   return await conn.begin(async tx=>{
    await tx.unsafe("SET LOCAL statement_timeout = '20s'");
    await tx.unsafe("SET LOCAL ROLE "+role);
    const r=await tx.unsafe("SELECT current_user AS effective_role");
    if(r.length!==1||r[0].effective_role!==role)throw Error("Role not effective.");
    return fn(tx);
   });
  }finally{await conn.end({timeout:5}).catch(()=>{});}
 }
 const query=role=>async(statement,params)=>{
  const allowed=pin===null?(role==="hoopcheck_story_supplemental_executor"?[STORY_CLEAR_ADMISSION_SQL]:[]):ROLE_SQL[role];
  if(!allowed?.includes(statement))return {rows:[{accepted:false}]};
  // Only the executor's exact begin statement is substituted. No fallback
  // if the shared budget wrapper is absent or denies admission.
  const boundStatement=pin!==null&&role==="hoopcheck_story_supplemental_executor"&&statement===sql.begin?STORY_CLEAR_BUDGET_BEGIN_SQL:statement;
  return {rows:await withRole(role,tx=>tx.unsafe(boundStatement,params))};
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
  const [job,permitId,maxRaw]=process.argv.slice(2);
  const maxRequests=maxRaw===undefined?undefined:Number(maxRaw);
  const apiKey=process.env.OPENAI_API_KEY,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(typeof job!=="string"||!uuid.test(job)||typeof permitId!=="string"||!uuid.test(permitId)||(maxRequests!==undefined&&(!Number.isSafeInteger(maxRequests)||maxRequests<1||maxRequests>481))||
   typeof apiKey!=="string"||!apiKey||apiKey.length>512||/\s/.test(apiKey)||!key)throw Error("Invalid clear scan request.");
  const target=resolveStoryWorkerTarget(process.env);
  if(!storyWorkerKeyMatches(target,key))throw Error("Unapproved clear scan project key.");
  // Production path must stay held until authoritative org-wide egress allowance and
  // provider/permission approval. The shared local reservation covers the bounded Storage read only, not
  // provider charges or permission. No workaround.
  if(target.mode!=="isolated"){console.log("story_clear_scan: held (isolated only)");return;}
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
