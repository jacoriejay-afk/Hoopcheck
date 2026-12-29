// Operator-only registration. This module does not register a hosted cron,
// read secrets on import, deploy a route, or provide default erasure proofs.
import {createClient} from "@supabase/supabase-js";
import {createPrivateDeletionScheduler} from "./account-deletion-private-scheduler.ts";
import {composePublicLaunchDeletionWorker} from "./account-deletion-public-launch.ts";

export function registerReviewedDeletionScheduler(
 scope:Parameters<typeof composePublicLaunchDeletionWorker>[1],
 options:{maxJobs?:number;allowReviewedCatalogRevocation?:boolean;onDiagnostic?:(diagnostic:{step:string;error:string;where?:string})=>void}={},
){
 if(typeof window!=="undefined")throw Error("Private deletion workers are server-only.");
 // Capture policy and batch authorization from code, not a job/request body.
 const policyVersion=scope.policyVersion;
 const approvedScope=Object.freeze({...scope,policyVersion,
  guards:Object.freeze({...scope.guards}),
  // Ordinary mode never snapshots or reads Apple signing/vault credentials.
  apple:options.allowReviewedCatalogRevocation===true?undefined:scope.appleRemote?scope.apple:scope.apple?Object.freeze({...scope.apple,config:Object.freeze({...scope.apple.config})}):undefined,
  completion:Object.freeze({...scope.completion,key:Buffer.from(scope.completion.key)}),
  reelCleanupProvider:scope.reelCleanupProvider
   ? Object.freeze({remove:scope.reelCleanupProvider.remove.bind(scope.reelCleanupProvider)})
   : undefined,
 });
 const approvedOptions=Object.freeze({...options});
 return createPrivateDeletionScheduler(policyVersion,({url,key,stillEnabled,databaseFetch})=>{
  const client=createClient(url,key,{
   auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},
   global:{fetch:databaseFetch},
  });
  return composePublicLaunchDeletionWorker(client,approvedScope,{...approvedOptions,enabled:true,runtimeGate:stillEnabled,onDiagnostic:approvedOptions.onDiagnostic});
 },undefined,undefined,{ordinaryAppleAbsenceOnly:approvedOptions.allowReviewedCatalogRevocation===true});
}
