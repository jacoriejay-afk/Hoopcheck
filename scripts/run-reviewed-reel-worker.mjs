// Explicit one-operation host entry point; no scheduler or automatic retry.
import {pathToFileURL} from "node:url";
import {runReviewedDirectReel} from "../lib/hoopreels/direct-reviewed-worker.mjs";
import {runReviewedDirectMuxCleanup} from "../lib/hoopreels/direct-reviewed-mux-cleanup.mjs";
import {isolatedProjectOrigin,isolatedWorkerBindingMatches} from "../lib/server/isolated-worker-project.mjs";
import {productionProjectOrigin} from "../lib/server/production-worker-project.mjs";
import {createReviewedReelProvider,downloadReviewedReel,runReviewedReelUpload,advanceReviewedReelModeration} from "../lib/hoopreels/reviewed-media-worker.mjs";
export async function run({env=process.env,mode,postId,createClient,providerFactory=createReviewedReelProvider}={}){
 if(mode==="direct-cleanup")return runReviewedDirectMuxCleanup({env,reelId:postId,createClient});
 if(["direct-upload","direct-resume","direct-moderation"].includes(mode)){
  if(env.HOOPREELS_DIRECT_MUX_BUDGET_APPROVED!=="true"||
   env.HOOPREELS_ISOLATED_APPROVED_DIRECT_REEL_ID!==postId)return "held";
  return runReviewedDirectReel({env,mode:mode.slice("direct-".length),reelId:postId,createClient,providerFactory});
 }
 if(env.HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED!=="true"||env.HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED!=="true")return "held";
 if(!["upload","resume","moderation"].includes(mode)||typeof postId!=="string"||! /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(postId))throw Error("Invalid worker configuration");
 const origin=env.NEXT_PUBLIC_SUPABASE_URL,key=env.SUPABASE_SERVICE_ROLE_KEY;
 if(typeof origin!=="string"||origin!==env.HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL||! /^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(origin)||typeof key!=="string"||!key||/\s/.test(key))throw Error("Invalid worker configuration");
 const autoSetting=env.HOOPREELS_ISOLATED_AUTO_PUBLISH;
 const allowAutomation=autoSetting==="true";
 if(origin==="https://vcprqpjkyubzzcjatdpx.supabase.co"||origin==="https://vcprqpjkyubzzcjatdpx.supabase.co/")throw Error("Retired isolated project");
 // This generic runner predates the production gate set and cannot enforce
 // it: it has no production preflight or budget-approval gate, no
 // application-level spend cap or reservation, no pilot fence and no
 // production Mux identity proof. Pointed at the production origin with
 // only the two flags above it would process production Reels around
 // every one of those controls, so the production origin is refused here
 // outright. Production processing runs only through
 // scripts/run-production-reel-worker.mjs (the production-pinned worker).
 if(origin===productionProjectOrigin||origin===productionProjectOrigin+"/")throw Error("Production Reel processing runs only through the production worker");
 if(allowAutomation&&origin!==isolatedProjectOrigin)throw Error("Automation is limited to the isolated project");
 const isolatedAck=env.HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF;
 if(origin===isolatedProjectOrigin && !isolatedWorkerBindingMatches(origin,isolatedAck,key))throw Error("Isolated worker binding not accepted");
 if(origin===isolatedProjectOrigin+"/")throw Error("Invalid isolated worker origin");
 const assertCurrent=()=>{
  if(env.HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED!=="true"||env.HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED!=="true"||
     env.NEXT_PUBLIC_SUPABASE_URL!==origin||env.HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL!==origin||
     env.SUPABASE_SERVICE_ROLE_KEY!==key||env.HOOPREELS_ISOLATED_AUTO_PUBLISH!==autoSetting||env.HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF!==isolatedAck)throw Error("Reel worker authorization no longer current");
 };
 assertCurrent();
 const provider=providerFactory({env});
 const factory=createClient??(await import("@supabase/supabase-js")).createClient;
 const client=factory(origin,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
 assertCurrent();
 const bucket=await client.storage.getBucket("hoopfeed-private-videos");
 assertCurrent();
 if(bucket.error||bucket.data?.public!==false)throw Error("Private bucket unavailable");
 return mode==="moderation"?advanceReviewedReelModeration({client,postId,provider,allowAutomation,assertCurrent}):runReviewedReelUpload({client,postId,provider,download:j=>downloadReviewedReel(j,env),assertCurrent,resume:mode==="resume"});
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{console.log("reel_worker: "+await run({mode:process.argv[2],postId:process.argv[3]}));}
 catch{console.error("reel_worker: requires reconciliation");process.exitCode=2;}
}
