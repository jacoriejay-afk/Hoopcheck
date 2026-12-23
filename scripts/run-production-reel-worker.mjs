// Explicit one-operation host entry point; no scheduler or automatic retry.
// Production counterpart of run-reviewed-reel-worker.mjs: it dispatches only
// to the production-pinned worker and refuses every other project by design.
import {pathToFileURL} from "node:url";
import {runProductionReviewedReel} from "../lib/hoopreels/production-reviewed-worker.mjs";
export async function run({env=process.env,mode,postId,createClient,providerFactory,cleanupProviderFactory,verifyProviderIdentity,request,download,inspect}={}){
 return runProductionReviewedReel({env,mode,postId,createClient,providerFactory,cleanupProviderFactory,verifyProviderIdentity,request,download,inspect});
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try{const result=await run({mode:process.argv[2],postId:process.argv[3]});
  console.log("reel_production_worker: "+(typeof result==="string"?result:JSON.stringify(result)));}
 catch{console.error("reel_production_worker: requires reconciliation");process.exitCode=2;}
}
