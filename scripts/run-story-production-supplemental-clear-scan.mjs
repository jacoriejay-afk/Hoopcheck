// Separate production entry point. Preserve the byte-pinned isolated runner
// and its credential bootstrap entirely. Default off; no claim/permit issuer,
// scheduler or publication authority. A real restricted silent permit and a
// separately qualified production budget must already exist in Postgres.
// Audio-bearing material is held, not sent to the moderation provider.
import {pathToFileURL} from "node:url";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {inspectVideoBytes,resolveStoryWorkerTarget} from "./run-story-video-inspection.mjs";
import {productionWorkerBindingMatches,productionProjectRef,productionProjectOrigin} from "../lib/server/production-worker-project.mjs";
import {fetchScanMedia} from "./run-story-video-machine-scan.mjs";
import {extractStoryReviewFrames} from "../lib/hoopfeed/story-supplemental-review.mjs";
import {createStorySupplementalClearBroker} from "../lib/hoopfeed/story-supplemental-clear-broker.mjs";
import {runStorySupplementalClearWorker} from "../lib/hoopfeed/story-supplemental-clear-worker.mjs";
import {readExistingStoryClearAdmission} from "../lib/hoopfeed/story-supplemental-clear-admission.mjs";
import {bindStoryClearRoleStatement,STORY_CLEAR_LOGIN_CHECK_SQL,STORY_CLEAR_DB_LOGIN,STORY_CLEAR_DB_ROLE} from "./run-story-supplemental-clear-scan.mjs";

const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const PRODUCTION_CHANNEL_ROLES=new Set(["hoopcheck_story_supplemental_executor","hoopcheck_story_supplemental_stopper","hoopcheck_story_machine_moderator"]);
const POOLER_HOST="aws-0-ap-northeast-2.pooler.supabase.com";
const CA_SHA256="700723581420dd1ac98fd7e9ac529f0ef210eadcaf87fc868a3ad7d114c2f3b7";
export function productionStoryClearConnectionOptions(value,ref){
 const denied=()=>Error("Unapproved dedicated production Story clear database.");
 let url,password;
 try{url=new URL(value??"");password=decodeURIComponent(url.password);}catch{throw denied();}
 if(ref!==productionProjectRef||!["postgres:","postgresql:"].includes(url.protocol)||url.hostname!==POOLER_HOST||
  url.port!=="5432"||url.pathname!=="/postgres"||url.search||url.hash||
  url.username!==STORY_CLEAR_DB_LOGIN+"."+ref||!password)throw denied();
 const ca=readFileSync(new URL("./certs/supabase-prod-ca-2021.crt",import.meta.url));
 if(createHash("sha256").update(ca).digest("hex")!==CA_SHA256)throw denied();
 return {host:POOLER_HOST,port:5432,database:"postgres",user:url.username,password,ssl:{ca:ca.toString("utf8"),servername:POOLER_HOST,rejectUnauthorized:true},max:1,prepare:false,connect_timeout:5,idle_timeout:10};
}
function createProductionRoleChannels(dbUrl,ref,pin){
 const options=productionStoryClearConnectionOptions(dbUrl,ref);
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
   if(!pin||!PRODUCTION_CHANNEL_ROLES.has(role)||!identity)return false;
   const grace=role==="hoopcheck_story_supplemental_stopper"?300000:0;
   return ["permit_id","job_id","scan_id","fence","video_sha256","thumbnail_sha256","source_sha256"].every(k=>identity[k]===pin[k])&&Date.now()<Date.parse(pin.expires_at)+grace;
  }
 };
}
async function main(){
 if(process.env.HOOPCHECK_STORY_CLEAR_SCAN_PRODUCTION_RUN_ENABLED!=="true"||process.env.HOOPCHECK_STORY_VIDEO_PRODUCTION_APPROVED!=="true"){console.log("story_clear_scan_production: disabled");return;}
 try{
  const target=resolveStoryWorkerTarget(process.env);
  if(target.mode!=="production"||target.ref!==productionProjectRef||target.origin!==productionProjectOrigin)throw Error("Unapproved production Story target.");
  const [job,permitId,maxRaw]=process.argv.slice(2);
  const maxRequests=maxRaw===undefined||maxRaw===""?undefined:Number(maxRaw);
  const apiKey=process.env.OPENAI_API_KEY,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(typeof job!=="string"||!uuid.test(job)||typeof permitId!=="string"||!uuid.test(permitId)||(maxRequests!==undefined&&(!Number.isSafeInteger(maxRequests)||maxRequests<1||maxRequests>481))||
   typeof apiKey!=="string"||!apiKey||apiKey.length>512||/\s/.test(apiKey)||!key)throw Error("Invalid clear scan request.");
  if(!productionWorkerBindingMatches(target.origin,target.ref,key))throw Error("Unapproved clear scan project key.");
  const channels=createProductionRoleChannels(process.env.HOOPCHECK_STORY_CLEAR_SCAN_DB_URL,target.ref,null);
  const admission=await readExistingStoryClearAdmission({job,permitId,requested:maxRequests,query:channels.executorQuery});
  if(!admission){console.log("story_clear_scan_production: held (no current independently issued silent scan permit)");return;}
  const {claim,identity,pin,approval}=admission;
  const bound=createProductionRoleChannels(process.env.HOOPCHECK_STORY_CLEAR_SCAN_DB_URL,target.ref,pin);
  const broker=createStorySupplementalClearBroker({identity,executorQuery:bound.executorQuery,stopperQuery:bound.stopperQuery,machineQuery:bound.machineQuery,
   readExact:async c=>fetchScanMedia(target.origin,key,c),
   readTranscript:async()=>null,
   assertRoleBinding:bound.assertRoleBinding});
  const result=await runStorySupplementalClearWorker({claim,approval,broker,reviewTransport:fetch,apiKey,inspect:inspectVideoBytes,extract:extractStoryReviewFrames});
  console.log("story_clear_scan_production: "+result.state);
 }catch{console.error("story_clear_scan_production: unavailable");process.exitCode=1;}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();
