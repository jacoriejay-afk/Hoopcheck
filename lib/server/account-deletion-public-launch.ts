// REVIEW ONLY: compose existing deletion effects, not a production registration.
// All remaining scope/retention proofs must be supplied by reviewed server adapters.
import type {SupabaseClient} from "@supabase/supabase-js";
import {deletionSteps,createDeletionWorkerTick,revokeDeletionAppleAuthorizations,createCompletionEffects} from "./account-deletion-orchestrator.ts";
import type {DeletionEffects,DeletionLease} from "./account-deletion-orchestrator.ts";
import {removeApprovedAccountMedia,removeApprovedAuthIdentity,assertApprovedAuthIdentityAbsent,blockAndRevokeApprovedSessions} from "./account-deletion-cleanup.ts";
import {checkDurablePrivateRowsStep,removeApprovedPrivateRows} from "./account-deletion-private-rows.ts";
import {checkDurableFeedCommentStep} from "./account-deletion-feed-comments.ts";
import {removeApprovedExportCopiesAndRetainReviews} from "./account-deletion-export-review.ts";
import {composeArenaDeletionEffects} from "./account-deletion-arena-composition.ts";
import {createDeletionStorageCatalog} from "./account-deletion-storage-catalog.ts";
import {cleanupDeletionStorageReels} from "../hoopreels/storage-reel-cleanup.mjs";
import {removeApprovedDeletionReels} from "./account-deletion-reel-cleanup.ts";
import {removeApprovedDeletionDmMedia} from "./account-deletion-dm-media-cleanup.ts";
import type {ReelCleanupProvider} from "../hoopreels/provider-cleanup.mjs";
import {revokeAppleAuthorization} from "./apple-sign-in-authorization.ts";
import type {RemoteAppleStep6} from "./apple-step6-machine.mjs";
import {assertNative2AssetsAbsent} from "./account-deletion-native2-absence.ts";

type Effect=DeletionEffects[keyof DeletionEffects];
// Server-only recovery mode. The DB grant is one-use and exact to a protected
// Test run. No account identifier is accepted from a workflow input.
type ExactStep8Binding={grant:string;run:string;revision:string};
const recoveryUuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
type Scope={
 policyVersion:string;
 approveScope:Effect;
 freezeAllWrites:Effect;
 preserveBilling:Effect;
 // Independent remaining provider/retention proof is still required.
 removeProviderMedia:Effect;
 reelCleanupProvider?:ReelCleanupProvider;
 removeRemainingRows:Effect;
 verifyFullErasure:Effect;
 storagePlan?:(lease:DeletionLease)=>Promise<Parameters<typeof removeApprovedAccountMedia>[2]>;
 privatePlan?:(lease:DeletionLease)=>Promise<Parameters<typeof removeApprovedPrivateRows>[2]>;
 guards:Omit<Parameters<typeof removeApprovedAccountMedia>[3],"readObject"|"assertNoRemainingMedia"> & Partial<Pick<Parameters<typeof removeApprovedAccountMedia>[3],"readObject"|"assertNoRemainingMedia">> & Partial<Pick<Parameters<typeof removeApprovedPrivateRows>[3],"assertApprovedCategory">>;
 appleRemote?:RemoteAppleStep6;
 apple?:{encryptionKey:Parameters<typeof revokeAppleAuthorization>[3];config:Parameters<typeof revokeAppleAuthorization>[4];fetcher?:typeof fetch};
 completion:Parameters<typeof createCompletionEffects>[2];
 readUser:Parameters<typeof createCompletionEffects>[1];
 completionFetcher?:typeof fetch;
};
const valid=(r:Awaited<ReturnType<Effect>>,receipt:string)=>{
 if(r?.confirmed!==true||r.receipt!==receipt)throw Error("Deletion sub-operation not confirmed.");
};
const confirmed=(receipt:string)=>({confirmed:true as const,receipt});
const count=(v:unknown)=>typeof v==="number"&&Number.isSafeInteger(v)&&v>=0;
export function composePublicLaunchDeletionWorker(admin:SupabaseClient,input:Scope,options:{exactIsolatedStep910?:ExactStep8Binding;exactIsolatedStep8?:ExactStep8Binding;enabled?:boolean;maxJobs?:number;allowReviewedCatalogRevocation?:boolean;runtimeGate?:()=>boolean;onDiagnostic?:(diagnostic:{step:string;error:string;where?:string})=>void}={}){
 if(typeof input.policyVersion!=="string"||!input.policyVersion.trim()||input.policyVersion.length>100)throw Error("Deletion policy approval required.");
 for(const name of ["approveScope","freezeAllWrites","preserveBilling","removeProviderMedia","removeRemainingRows","verifyFullErasure","readUser"] as const)
  if(typeof input[name]!=="function")throw Error("Incomplete deletion composition.");
 for(const name of ["assertLease","assertFrozen","assertReadyForAuthDeletion"] as const)
  if(typeof input.guards?.[name]!=="function")throw Error("Incomplete deletion proof registration.");
 const customPrivateProof=[input.privatePlan,input.guards.assertApprovedCategory];
 if(customPrivateProof.some(v=>v!==undefined)&&!customPrivateProof.every(v=>typeof v==="function"))throw Error("Incomplete private row proof registration.");
 const customStorage=[input.storagePlan,input.guards.readObject,input.guards.assertNoRemainingMedia];
 if(input.reelCleanupProvider!==undefined&&typeof input.reelCleanupProvider.remove!=="function")throw Error("Incomplete Reel cleanup provider registration.");
 if(customStorage.some(v=>v!==undefined)&&!customStorage.every(v=>typeof v==="function"))throw Error("Incomplete Storage proof registration.");
 const catalogAllowed=options.allowReviewedCatalogRevocation===true;
 if(catalogAllowed&&input.appleRemote)throw Error("Ordinary Apple absence scope cannot use remote transport.");
 const storage=createDeletionStorageCatalog(admin);
 const scope=Object.freeze({...input,storagePlan:input.storagePlan??storage.storagePlan,
  guards:Object.freeze({...input.guards,readObject:input.guards.readObject??storage.readObject,assertNoRemainingMedia:input.guards.assertNoRemainingMedia??storage.assertNoRemainingMedia}),
  reelCleanupProvider:input.reelCleanupProvider?Object.freeze({remove:input.reelCleanupProvider.remove.bind(input.reelCleanupProvider)}):undefined,
  // Do not dereference either legacy credential getter in ordinary mode.
  apple:input.appleRemote||catalogAllowed||!input.apple?null:Object.freeze({...input.apple,config:Object.freeze({...input.apple.config})})});
 const runtimeGate=options.runtimeGate??(()=>true);
 const enabled=()=>optionsEnabled&&runtimeGate()&&process.env.ACCOUNT_DELETION_WORKER_ENABLED==="true"&&process.env.ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED==="true"&&
  (!catalogAllowed||(
   process.env.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED==="true"&&
   process.env.ACCOUNT_DELETION_ZERO_FINANCIAL_ONLY_ENABLED==="true"&&
   process.env.ACCOUNT_DELETION_ORDINARY_ZERO_ARENA_ENABLED==="true"&&
   process.env.ACCOUNT_DELETION_ORDINARY_ZERO_REVIEW_ENABLED==="true"&&
   process.env.ACCOUNT_DELETION_ARENA_ERASURE_ENABLED!=="true"&&
   process.env.ACCOUNT_DELETION_ARENA_VENUE_ERASURE_ENABLED!=="true"&&
   (process.env.ACCOUNT_DELETION_APPLE_REMOTE_ENABLED!=="true"||process.env.ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED==="false")&&
   process.env.ACCOUNT_DELETION_APPLE_REMOTE_EFFECTS_ENABLED!=="true"));
 const optionsEnabled=options.enabled===true;
 const boundary=async(l:DeletionLease,frozen:boolean)=>{
  if(!enabled()||l.policyVersion!==scope.policyVersion)throw Error("Deletion composition unavailable.");
  await scope.guards.assertLease(l);
  if(frozen)await scope.guards.assertFrozen(l);
  if(!enabled())throw Error("Deletion composition unavailable.");
 };
 const feedMediaCleanupGate=async(l:DeletionLease,action:"erasure_ready"|"erasure_finalize")=>{
  if(process.env.HOOPCHECK_FEED_MEDIA_CLEANUP_CAPTURE_REQUIRED!=="true")return;
  await boundary(l,true);
  const result=await admin.rpc("hoopfeed_media_cleanup_"+action,{p_owner:l.ownerId}).abortSignal(AbortSignal.timeout(15000));
  if(result.error||result.data!==true)throw Error("Feed media cleanup not confirmed.");
  await boundary(l,true);
 };
 const bindings=(l:DeletionLease)=>({p_request:l.requestId,p_owner:l.ownerId,p_fence:l.fence});
 const ownerResidualProof=async(l:DeletionLease,name:"erase_approved_deletion_owner_residuals"|"verify_approved_deletion_owner_residuals_before_auth"|"verify_approved_deletion_owner_residuals_absent"|"verify_approved_deletion_exports_absent"|
  "erase_approved_deletion_shared_groups"|"verify_approved_deletion_shared_groups_before_auth"|"verify_approved_deletion_shared_groups_absent"|"verify_approved_deletion_provider_catalog_absent")=>{
  await boundary(l,true);
  const result=await admin.rpc(name,{...bindings(l),p_policy:l.policyVersion});
  if(result.error||result.data!==true)throw Error("Account-owned residual proof unavailable.");
  await boundary(l,true);
 };
 const rpc=async(l:DeletionLease,name:string)=>{
  await boundary(l,true);
  const result=await admin.rpc(name,bindings(l));
  if(result.error||result.data?.ok!==true)throw Error("Deletion provider scope unconfirmed.");
  await boundary(l,true);return result.data;
 };
 const exact910=options.exactIsolatedStep910?Object.freeze({...options.exactIsolatedStep910}):null;
 const exact=options.exactIsolatedStep8?Object.freeze({...options.exactIsolatedStep8}):null;
 if(exact&&exact910)throw Error("Exact recovery modes are mutually exclusive.");
 const absentCompletionEffect:Effect=async()=>{throw Error("Completion not authorized for exact Step8 recovery.");};
 const completion=(exact||exact910)?{capture_completion_contact:absentCompletionEffect,notify_completion:absentCompletionEffect,remove_completion_contact:absentCompletionEffect}:createCompletionEffects(admin,scope.readUser,scope.completion,scope.completionFetcher,l=>boundary(l,false));
 const base:DeletionEffects={
  approve_scope:async(l,k)=>{valid(await scope.approveScope(l,k),"approved_full_deletion_scope");return confirmed("approved_full_deletion_scope");},
  capture_completion_contact:completion.capture_completion_contact,
  freeze_account_writes:async(l,k)=>{valid(await scope.freezeAllWrites(l,k),"full_account_write_freeze_verified");await boundary(l,true);return confirmed("full_account_write_freeze_verified");},
  revoke_sessions:async(l)=>{const r=await blockAndRevokeApprovedSessions(admin,l,scope.guards,undefined,{allowReviewedCatalogRevocation:catalogAllowed});valid(r,"auth_sessions_absent_and_login_blocked");return r;},
  preserve_lawful_billing_records:async(l,k)=>{valid(await scope.preserveBilling(l,k),"lawful_billing_retention_proof_verified");return confirmed("lawful_billing_retention_proof_verified");},
  revoke_apple_authorizations:async(l)=>{
   if(catalogAllowed){
    await boundary(l,true);
    // A service-only, exact Step6 proof of genuine absence: no credential
    // envelopes, remote preflight, legacy revoke, or fabricated ack receipt.
    const proof=await admin.rpc("deletion_ordinary_apple_absence_guard",{...bindings(l),p_policy:l.policyVersion,p_step6:true});
    if(proof.error||proof.data!==true)throw Error("Ordinary Apple absence not confirmed.");
    await boundary(l,true);
    return confirmed("apple_revocations_verified");
   }
   // A runtime mode change cannot accidentally fall through into a provider.
   if(process.env.ACCOUNT_DELETION_AUTH_CATALOG_REVOCATION_ENABLED==="true")throw Error("Ordinary Apple absence scope changed.");
   if(scope.appleRemote){await boundary(l,true);const result=await scope.appleRemote.execute(admin,l,()=>boundary(l,true));valid(result,"apple_revocations_verified");await boundary(l,true);return confirmed("apple_revocations_verified");}
   if(!scope.apple)throw Error("Apple deletion scope unavailable.");
   const apple=scope.apple;
   return revokeDeletionAppleAuthorizations(admin,l,(envelope,owner,subject)=>revokeAppleAuthorization(envelope,owner,subject,apple.encryptionKey,apple.config,apple.fetcher),()=>boundary(l,true));
  },
  remove_user_media:async(l,k)=>{
   await feedMediaCleanupGate(l,"erasure_ready");
   const prepared=await rpc(l,"prepare_approved_deletion_reels");
   if(typeof prepared.provider_cleanup_required!=="boolean")throw Error("Reel scope unavailable.");
   if(prepared.storage_cleanup_required!==undefined&&typeof prepared.storage_cleanup_required!=="boolean")throw Error("Storage Reel scope unavailable.");
   if(prepared.storage_cleanup_required===true){
    valid(await cleanupDeletionStorageReels({client:admin,lease:l,assertCurrent:()=>boundary(l,true)}),"approved_storage_reel_media_absent");
   }
   if(prepared.provider_cleanup_required&&scope.reelCleanupProvider){
    valid(await removeApprovedDeletionReels(admin,l,scope.reelCleanupProvider,()=>boundary(l,true)),"approved_reel_provider_media_absent");
   }
   await boundary(l,true);
   valid(await removeApprovedDeletionDmMedia(admin,l,()=>boundary(l,true)),"approved_dm_media_absent");
   await boundary(l,true);
   valid(await scope.removeProviderMedia(l,k),"all_approved_external_media_absent");
   const after=await rpc(l,"prepare_approved_deletion_reels");
   if(after.provider_cleanup_required!==false||(after.storage_cleanup_required!==undefined&&after.storage_cleanup_required!==false))throw Error("Reel media still unresolved.");
   const plan=await scope.storagePlan(l);await boundary(l,true);
   valid(await removeApprovedAccountMedia(admin,l,plan,scope.guards),"media_verified");
   await boundary(l,true);
   await storage.retireApprovedGroupMedia(l);
   await boundary(l,true);
   return confirmed("approved_storage_and_provider_media_absent");
  },
  remove_or_anonymize_user_data:async(l,k)=>{
   const reels=await rpc(l,"scrub_approved_deletion_reels");
   if(!count(reels.removed_jobs))throw Error("Reel records not confirmed.");
   valid(await removeApprovedExportCopiesAndRetainReviews(admin,l,scope.guards.assertFrozen),"approved_export_copies_and_retained_reviews_verified");
   await boundary(l,true);
   const prefs=await admin.rpc("erase_approved_deletion_preferences",bindings(l));
   if(prefs.error||prefs.data!==true)throw Error("Private preferences erasure not confirmed.");
   await boundary(l,true);
   if(scope.privatePlan&&scope.guards.assertApprovedCategory){
    const plan=await scope.privatePlan(l);await boundary(l,true);
    valid(await removeApprovedPrivateRows(admin,l,plan,{...scope.guards,assertApprovedCategory:scope.guards.assertApprovedCategory}),"approved_private_rows_absent");
   }else{
    valid(await checkDurablePrivateRowsStep(admin,l,"erase",()=>boundary(l,true)),"approved_private_rows_absent");
   }
   await boundary(l,true);
   await ownerResidualProof(l,"erase_approved_deletion_owner_residuals");
   await ownerResidualProof(l,"erase_approved_deletion_shared_groups");
   valid(await checkDurableFeedCommentStep(admin,l,"erase",()=>boundary(l,true)),"approved_feed_comments_absent");
   await boundary(l,true);
   valid(await scope.removeRemainingRows(l,k),"all_remaining_approved_relational_rows_resolved");
   return confirmed("approved_non_arena_relational_erasure_verified");
  },
  delete_auth_identity:async(l)=>{
   const guards={...scope.guards,assertReadyForAuthDeletion:async(current:Parameters<typeof scope.guards.assertReadyForAuthDeletion>[0])=>{
    await scope.guards.assertReadyForAuthDeletion(current);
    await ownerResidualProof(l,"verify_approved_deletion_owner_residuals_before_auth");
    await ownerResidualProof(l,"verify_approved_deletion_exports_absent");
    await ownerResidualProof(l,"verify_approved_deletion_shared_groups_before_auth");
    await feedMediaCleanupGate(l,"erasure_ready");
    await storage.assertPreAuthStorageAbsence(l);
    await ownerResidualProof(l,"verify_approved_deletion_provider_catalog_absent");
   }};
   return removeApprovedAuthIdentity(admin,l,guards);
  },
  verify_erasure:async(l,k)=>{
   await boundary(l,true);
   const proof=await admin.rpc("verify_approved_deletion_known_absence",bindings(l));
   if(proof.error||proof.data!==true)throw Error("Known account records remain or proof unavailable.");
   await boundary(l,true);
   await storage.assertFinalStorageAbsence(l);
   await boundary(l,true);
   await ownerResidualProof(l,"verify_approved_deletion_owner_residuals_absent");
   await ownerResidualProof(l,"verify_approved_deletion_exports_absent");
   await ownerResidualProof(l,"verify_approved_deletion_shared_groups_absent");
   await ownerResidualProof(l,"verify_approved_deletion_provider_catalog_absent");
   if(!scope.privatePlan)await checkDurablePrivateRowsStep(admin,l,"verify",()=>boundary(l,true));
   await checkDurableFeedCommentStep(admin,l,"verify",()=>boundary(l,true));
   await assertApprovedAuthIdentityAbsent(admin,l,{assertLease:()=>boundary(l,true)});
   await feedMediaCleanupGate(l,"erasure_finalize");
   // This readback is deliberately partial. Independent residual and provider
   // proof still must succeed before the full erasure receipt can be issued.
   valid(await scope.verifyFullErasure(l,k),"full_non_arena_erasure_verified");
   return confirmed("full_non_arena_erasure_verified");
  },
  notify_completion:completion.notify_completion,
  remove_completion_contact:completion.remove_completion_contact,
 };
 const composed=composeArenaDeletionEffects(admin,base,scope.guards.assertFrozen,scope.policyVersion);
 // After auth hard deletion, full absence proof and the notification state are
 // still required, but the freeze guard must not assume an existing Auth row.
 const guarded=Object.fromEntries(deletionSteps.map((step,index)=>[step,async(l:DeletionLease,k:string)=>{
  if(k!==l.requestId+":"+step)throw Error("Invalid deletion step key.");
  await boundary(l,index>=3&&index<=8);
  // Run before the composed Arena and other Step 8 effects; do not partially
  // erase related records when the owner still has a held Native2 asset.
  if(step==="remove_or_anonymize_user_data")await assertNative2AssetsAbsent(admin,l,7,()=>boundary(l,true));
  const result=await composed[step](l,k);
  await boundary(l,index>=2&&index<=7);
  return result;
 }])) as DeletionEffects;
 if(exact910){
  let used=false;
  const binding={p_grant:exact910.grant,p_run:exact910.run,p_revision:exact910.revision};
  return async(signal?:AbortSignal)=>{
   const held={status:"error" as const,completed:0};
   if(used||signal?.aborted||!enabled()||process.env.HOOPCHECK_D5_ISOLATED_RESTRICTED_REMAINING_ENABLED!=="true"||process.env.HOOPCHECK_FEED_MEDIA_CLEANUP_CAPTURE_REQUIRED!=="true"||
    process.env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF!=="oibsppyngtbfaitlxlvl"||process.env.NEXT_PUBLIC_SUPABASE_URL!=="https://oibsppyngtbfaitlxlvl.supabase.co"||
    !recoveryUuid.test(exact910.grant)||!(/^[1-9][0-9]{0,29}$/).test(exact910.run)||!(/^[a-f0-9]{40}$/).test(exact910.revision))return held;
   used=true;
   try{
    const claim=await admin.rpc("claim_isolated_exact_step910",binding);
    if(claim.error||!Array.isArray(claim.data)||claim.data.length!==1)return held;
    const row=claim.data[0];
    if(!recoveryUuid.test(row?.request_id??"")||!recoveryUuid.test(row?.owner_id??"")||!recoveryUuid.test(row?.fence??"")||row.policy_version!==scope.policyVersion||
     !Array.isArray(row.completed)||row.completed.length!==8||!row.completed.every((s:unknown,i:number)=>s===deletionSteps[i]))return held;
    let l:DeletionLease=Object.freeze({requestId:row.request_id,ownerId:row.owner_id,fence:row.fence,policyVersion:row.policy_version,completed:Object.freeze([...row.completed])});
    for(const [step,receipt] of [["delete_auth_identity","auth_absence_verified"],["verify_erasure","arena_and_approved_account_absence_verified"]] as const){
     const r=await guarded[step](l,l.requestId+":"+step);
     if(r.confirmed!==true||r.receipt!==receipt)return held;
     await boundary(l,true);
     const ack=await admin.rpc("checkpoint_isolated_exact_step910",{...binding,...bindings(l),p_step:step});
     if(ack.error||ack.data!==true)return held;
     l=Object.freeze({...l,completed:Object.freeze([...l.completed,step])});
    }
    return {status:"limit" as const,completed:0}; // Step11/12 never enter this lane.
   }catch{return held;}
  };
 }
 if(exact){
  let used=false;
  const binding={p_grant:exact.grant,p_run:exact.run,p_revision:exact.revision};
  return async(signal?:AbortSignal)=>{
   const held={status:"error" as const,completed:0};
   if(used||signal?.aborted||!enabled()||process.env.HOOPCHECK_D5_ISOLATED_RESTRICTED_REMAINING_ENABLED!=="true"||
    process.env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF!=="oibsppyngtbfaitlxlvl"||process.env.NEXT_PUBLIC_SUPABASE_URL!=="https://oibsppyngtbfaitlxlvl.supabase.co"||
    !recoveryUuid.test(exact.grant)||!(/^[1-9][0-9]{0,29}$/).test(exact.run)||!(/^[a-f0-9]{40}$/).test(exact.revision))return held;
   used=true;
   try{
    const claim=await admin.rpc("claim_isolated_exact_step8",binding);
    if(claim.error||!Array.isArray(claim.data)||claim.data.length!==1)return held;
    const row=claim.data[0];
    if(!recoveryUuid.test(row?.request_id??"")||!recoveryUuid.test(row?.owner_id??"")||!recoveryUuid.test(row?.fence??"")||row.policy_version!==scope.policyVersion||
     !Array.isArray(row.completed)||row.completed.length!==7||!row.completed.every((s:unknown,i:number)=>s===deletionSteps[i]))return held;
    const l:DeletionLease=Object.freeze({requestId:row.request_id,ownerId:row.owner_id,fence:row.fence,policyVersion:row.policy_version,completed:Object.freeze([...row.completed])});
    const r=await guarded.remove_or_anonymize_user_data(l,l.requestId+":remove_or_anonymize_user_data");
    if(r.confirmed!==true||r.receipt!=="arena_and_approved_relational_erasure_verified")return held;
    await boundary(l,true);
    const ack=await admin.rpc("checkpoint_isolated_exact_step8",{...binding,...bindings(l)});
    if(ack.error||ack.data!==true)return held;
    // No full account completion status, no global claim, no fail/release,
    // no Step9+ call. The durable ordinary lease expires naturally.
    return {status:"limit" as const,completed:0};
   }catch{return held;}
  };
 }
 const tick=createDeletionWorkerTick({rpc:(name,args)=>{if(!enabled())throw Error("Deletion composition unavailable.");return admin.rpc(name,args);}},guarded,{enabled:optionsEnabled,maxJobs:options.maxJobs,onDiagnostic:options.onDiagnostic});
 return async(signal?:AbortSignal)=>!enabled()?{status:"disabled" as const,completed:0}:tick(signal);
}
