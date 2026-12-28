// Unconnected, source-only Free operator integration. Not a workflow, route,
// provider factory, billing-plan attestation or live authorization host.
// The trusted protected host/coordinator described in the contract is still
// required. Never call the paid worker with a synthetic positive USD cap.
import {randomUUID} from "node:crypto";
import {runReviewedReelUpload,advanceReviewedReelModeration,validateReelLease} from "./reviewed-media-worker.mjs";
const U=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/, H=/^[0-9a-f]{64}$/, R=/^[0-9a-f]{40}$/, RUN=/^[1-9][0-9]{0,19}$/, PID=/^[A-Za-z0-9_-]{8,120}$/;
const ORG="02ggfl",ENV="82rt25",PROJECT="ucbdceaieyenljcwlhnj",ORIGIN="https://ucbdceaieyenljcwlhnj.supabase.co";
const REQUIRED=["video:read","video:write","robots:read","robots:write"],WINDOW=300000;
const PIN=["reservation_id","authorization_id","run_id","revision","post_id","owner_id","source_id","source_sha256","mode"];
const RECEIPT=["pin","organization_id","environment_id","environment_name","permissions","project_ref","generation","evidence_sha256","approval_sha256","writer_fence_sha256","observed_ms","expires_ms","cycle_start_ms","cycle_end_ms","provider_assets","provider_robots_units","provider_delivery_minutes","plan","payment_present","provider_caps_verified","complete_org_inventory","writers_exclusive_drained","directives_drained","owner_reviewed","app_source_current","privacy_current","auto_publish","publication_current"];
const ROW=[...PIN,"invocation_id","generation","fence","phase","upload_id","asset_id","playback_id","job_id","slot_held","robots_units_held"];
const PHASES=["reserved","bound","creating","issued","transferring","transferred","asset_confirmed","moderating","job_acknowledged"];
const fail=()=>Error("Free Reel held; reconcile exact protected operation");
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const uuid=x=>typeof x==="string"&&U.test(x),pid=x=>typeof x==="string"&&PID.test(x),hex=x=>typeof x==="string"&&H.test(x),int=(v,a,b)=>Number.isSafeInteger(v)&&v>=a&&v<=b;
const same=(a,b,keys)=>keys.every(k=>a[k]===b[k]);
const goodPin=x=>exact(x,PIN)&&["reservation_id","authorization_id","post_id","owner_id","source_id"].every(k=>uuid(x[k]))&&x.authorization_id!==x.reservation_id&&typeof x.run_id==="string"&&RUN.test(x.run_id)&&typeof x.revision==="string"&&R.test(x.revision)&&hex(x.source_sha256)&&["upload","moderation"].includes(x.mode);
const perms=p=>Array.isArray(p)&&p.length<=16&&new Set(p).size===p.length&&p.every(x=>typeof x==="string"&&/^[a-z]+:(?:read|write)$/.test(x))&&REQUIRED.every(x=>p.includes(x));
function currentReceipt(v,pin,t){
 if(!exact(v,RECEIPT)||!goodPin(v.pin)||!same(v.pin,pin,PIN)||v.organization_id!==ORG||v.environment_id!==ENV||v.project_ref!==PROJECT||
  typeof v.environment_name!=="string"||!v.environment_name||v.environment_name.trim()!==v.environment_name||v.environment_name.length>=160||v.environment_name==="HoopCheck Test"||!perms(v.permissions)||!uuid(v.generation)||
  !["evidence_sha256","approval_sha256","writer_fence_sha256"].every(k=>hex(v[k]))||
  ![t,v.observed_ms,v.expires_ms,v.cycle_start_ms,v.cycle_end_ms].every(Number.isSafeInteger)||v.cycle_start_ms>v.observed_ms||v.observed_ms>t||v.expires_ms<=t||v.expires_ms-v.observed_ms>WINDOW||v.expires_ms>v.cycle_end_ms||
  !int(v.provider_assets,0,10)||!int(v.provider_robots_units,0,100000)||!int(v.provider_delivery_minutes,0,99999)||v.plan!=="free"||v.payment_present!==false||
  !["provider_caps_verified","complete_org_inventory","writers_exclusive_drained","directives_drained","owner_reviewed","app_source_current","privacy_current"].every(k=>v[k]===true)||
  typeof v.auto_publish!=="boolean"||typeof v.publication_current!=="boolean"||(v.auto_publish&&!v.publication_current))return null;
 return Object.freeze({...v,pin:Object.freeze({...v.pin}),permissions:Object.freeze([...v.permissions].sort())});
}
function receiptIdentity(v){return JSON.stringify(RECEIPT.map(k=>k==="pin"?PIN.map(x=>v.pin[x]):v[k]))}
function matchWhoami(v,receipt){
 return v&&v.organization_id===ORG&&v.organization_name==="HoopCheck"&&v.environment_id===ENV&&v.environment_name===receipt.environment_name&&v.environment_type==="production"&&perms(v.permissions)&&
  JSON.stringify([...v.permissions].sort())===JSON.stringify(receipt.permissions);
}
// This row comes only from the actual atomic shared org coordinator, not
// caller JSON. Exact phase and immutable identity are independently checked.
function checkedRow(v,pin,receipt,invocationId){
 if(!exact(v,ROW)||!same(v,pin,PIN)||v.invocation_id!==invocationId||v.generation!==receipt.generation||!PHASES.includes(v.phase)||v.slot_held!==true||v.robots_units_held!==1300||
  !(v.fence===null||uuid(v.fence))||!["upload_id","asset_id","playback_id","job_id"].every(k=>v[k]===null||pid(v[k])))throw fail();
 const n=PHASES.indexOf(v.phase);
 if((n===0&&v.fence!==null)||(n>0&&!uuid(v.fence))||(n<3?v.upload_id!==null:!pid(v.upload_id))||
  (n<6?(v.asset_id!==null||v.playback_id!==null):(!pid(v.asset_id)||!pid(v.playback_id)))||(n<8?v.job_id!==null:!pid(v.job_id)))throw fail();
 return Object.freeze({...v});
}
const adapterMethods=["readApproval","openAuthorization","readReservation","bindClaim","burn","record","releaseNoEffect","retireAuthorization"];
const providerMethods=["create","transfer","asset","moderate","moderation"];
// assertProduction and coordinator are trusted host dependency interfaces,
// not environment flags. openAuthorization MUST atomically consume the exact
// owner approval and reserve (new upload) or adopt (fresh moderation
// continuation) the SAME already-accounted reservation with no duplicate
// capacity. Burn MUST revalidate app consent/source/work CAS and all org
// liabilities under the shared lock, plus fresh plan/owner evidence.
export async function runFreeReviewedReelOperator({enabled=false,pin,expectedRevision,coordinator,appClient,reviewedProvider,assertProduction,download,inspect,now=Date.now}={}){
 if(enabled!==true||!goodPin(pin)||pin.revision!==expectedRevision||typeof now!=="function"||typeof assertProduction!=="function"||
  typeof appClient?.rpc!=="function"||typeof reviewedProvider?.readWhoami!=="function"||!adapterMethods.every(k=>typeof coordinator?.[k]==="function")||
  !providerMethods.every(k=>typeof reviewedProvider?.[k]==="function")||(pin.mode==="upload"&&(typeof download!=="function"||typeof inspect!=="function")))return "held";
 pin=Object.freeze({...pin});const invocationId=randomUUID(),context=Object.freeze({...pin,invocation_id:invocationId});let approval,row,started=false,burned=false,reconcile=false,appEffect=false,result="held",appPhase=null,claimCalled=false,readCalled=false;
 let authActive=false,lastAsset=null,lastGrant=null,lastModeration=null;
 const production=()=>{
  // Real host must derive these from the exact existing protected project,
  // private bucket, role, pilot/source and flag checks. No request booleans.
  const c=assertProduction();
  if(!c||c.origin!==ORIGIN||c.project_ref!==PROJECT||c.revision!==pin.revision||c.pilot_owner_id!==pin.owner_id||c.private_bucket!==true||
   !["preflight_approved","worker_enabled","provider_approved","pilot_owner_current","paid_route_disabled"].every(k=>c[k]===true)||
   c.isolated_auto_publish!==false||typeof c.auto_publish!=="boolean"||typeof c.durable_publication!=="boolean")throw fail();
  if(approval&&approval.auto_publish!==(c.auto_publish&&c.durable_publication))throw fail();
 };
 const time=(min=0)=>{production();if(!approval||!Number.isSafeInteger(now())||approval.expires_ms-now()<=min)throw fail()};
 const refresh=async(min=0)=>{
  production();const v=currentReceipt(await coordinator.readApproval(context),pin,now());
  if(!v||(approval&&receiptIdentity(approval)!==receiptIdentity(v)))throw fail();
  approval=v;time(min);
 };
 const checked=async()=>{
  const v=checkedRow(await coordinator.readReservation(context),pin,approval,invocationId);
  if(row&&!same(v,row,ROW))throw fail();return v;
 };
 const mutate=async(kind,expected,next,minMs)=>{
  await refresh(minMs);await checked();
  if(row.phase!==expected||(kind==="create_moderation"&&approval.provider_robots_units+1300>100000))throw fail();
  const who=await reviewedProvider.readWhoami();if(!matchWhoami(who,approval))throw fail();
  await refresh(minMs);await checked();
  // A lost coordinator burn response is an unknown operation admission;
  // close authorization, never retry/release the reservation.
  burned=true;const prior=row;
  const v=checkedRow(await coordinator.burn(context,{kind,expected,next,fence:prior.fence,app_phase:appPhase,upload_id:prior.upload_id,asset_id:prior.asset_id}),pin,approval,invocationId);
  if(!same(v,prior,ROW.filter(k=>k!=="phase"))||v.phase!==next)throw fail();row=v;
  // Newly revoked consent/expiry after a completed burn holds the already
  // consumed admission. Never release/replay it on this boundary.
  await refresh(minMs);await checked();time(minMs);
 };
 const observe=async(kind,expected,next,fields)=>{
  // Acknowledging a genuine provider result is non-provider accounting and
  // may land after plan expiry. All subsequent effects still require fresh
  // current authorization. On failure, outcome remains held.
  if(row.phase!==expected)throw fail();reconcile=true;const prior=row;
  const v=checkedRow(await coordinator.record(context,{kind,expected,next,fence:prior.fence,...fields}),pin,approval,invocationId);
  const changed=new Set(["phase",...Object.keys(fields)]);
  if(!same(v,prior,ROW.filter(k=>!changed.has(k)))||v.phase!==next||Object.entries(fields).some(([k,x])=>v[k]!==x))throw fail();
  row=v;reconcile=false;
 };
 const readProvider=async()=>{await refresh();await checked();if(!matchWhoami(await reviewedProvider.readWhoami(),approval))throw fail();await refresh();await checked()};
 const guardedProvider={
  async create(post){
   if(pin.mode!=="upload"||post!==pin.post_id||appPhase!=="creating"||lastGrant!==null)throw fail();
   await mutate("create_upload","bound","creating",30000);
   reconcile=true;const grant=await reviewedProvider.create(post);
   if(!pid(grant?.uploadId)||typeof grant.url!=="string")throw fail();
   await observe("upload_issued","creating","issued",{upload_id:grant.uploadId});lastGrant=grant;time();return grant;
  },
  async transfer(grant,bytes,contentType){
   if(pin.mode!=="upload"||appPhase!=="transferring"||grant!==lastGrant||grant?.uploadId!==row.upload_id)throw fail();
   await mutate("transfer_upload","issued","transferring",150000);
   reconcile=true;if(await reviewedProvider.transfer(grant,bytes,contentType)!==true)throw fail();
   await observe("transfer_confirmed","transferring","transferred",{});
   lastGrant=null;time();return true;
  },
  async asset(post,uploadId,options={}){
   if(pin.mode!=="moderation"||post!==pin.post_id||uploadId!==row.upload_id||!["transferring","transferred"].includes(appPhase)||
    !["transferring","transferred","asset_confirmed"].includes(row.phase)||(appPhase==="transferring"&&options.requireGeneratedCaptions===true)||
    (appPhase==="transferred"&&options.requireGeneratedCaptions!==approval.auto_publish))throw fail();
   await readProvider();const a=await reviewedProvider.asset(post,uploadId,options);
   if(a===null){time();return null}
   if(!pid(a?.assetId)||!pid(a.playbackId))throw fail();
   if(row.phase==="asset_confirmed"&&(row.asset_id!==a.assetId||row.playback_id!==a.playbackId))throw fail();
   if(row.phase!=="asset_confirmed")await observe(row.phase==="transferring"?"reconcile_exact_ready_asset":"asset_confirmed",row.phase,"asset_confirmed",{asset_id:a.assetId,playback_id:a.playbackId});
   lastAsset=a;time();return a;
  },
  async moderate(asset){
   if(pin.mode!=="moderation"||appPhase!=="moderation_creating"||lastAsset?.assetId!==asset||row.asset_id!==asset)throw fail();
   await mutate("create_moderation","asset_confirmed","moderating",30000);
   reconcile=true;const job=await reviewedProvider.moderate(asset);if(!pid(job))throw fail();
   await observe("job_acknowledged","moderating","job_acknowledged",{job_id:job});time();return job;
  },
  async moderation(asset,job,{allowAutomation}={}){
   if(pin.mode!=="moderation"||appPhase!=="moderation_submitted"||row.phase!=="job_acknowledged"||row.asset_id!==asset||row.job_id!==job||allowAutomation!==approval.auto_publish)throw fail();
   await readProvider();const v=await reviewedProvider.moderation(asset,job,{allowAutomation});
   if(![null,"machine_clean","human_review","flagged"].includes(v)||(v==="machine_clean"&&!approval.auto_publish))throw fail();
   lastModeration=v;time();return v;
  }
 };
 const client={async rpc(name,args){
  await refresh();await checked();
  if(name==="claim_reviewed_reel_work"){
   if(pin.mode!=="upload"||claimCalled||row.phase!=="reserved"||!exact(args,["p_post"])||args.p_post!==pin.post_id)throw fail();
   claimCalled=true;const r=await appClient.rpc(name,args);if(r.error)throw fail();
   if(r.data===null){if(await coordinator.releaseNoEffect(context,{expected:"reserved",reason:"claim_returned_null"})!==true)throw fail();return r}
   appEffect=true;const lease=validateReelLease(r.data,pin.post_id);
   if(lease.owner_id!==pin.owner_id||lease.source_id!==pin.source_id||lease.approved_sha256!==pin.source_sha256||!uuid(lease.fence))throw fail();
   await refresh();const v=checkedRow(await coordinator.bindClaim(context,{fence:lease.fence,owner_id:lease.owner_id,source_id:lease.source_id,source_sha256:lease.approved_sha256}),pin,approval,invocationId);
   if(v.phase!=="bound"||v.fence!==lease.fence||!same(v,row,ROW.filter(k=>!["phase","fence"].includes(k))))throw fail();row=v;appPhase="claimed";return r;
  }
  if(name==="read_reviewed_reel_work"){
   if(pin.mode!=="moderation"||readCalled||!exact(args,["p_post"])||args.p_post!==pin.post_id)throw fail();
   readCalled=true;const r=await appClient.rpc(name,args);if(r.error)throw fail();if(r.data===null)return r;
   const j=r.data;
   if(j.post_id!==pin.post_id||j.fence!==row.fence||!["transferring","transferred","moderation_submitted","moderation_creating","human_review","flagged"].includes(j.state)||
    j.upload_id!==row.upload_id||(j.asset_id!=null&&j.asset_id!==row.asset_id)||(j.moderation_id!=null&&j.moderation_id!==row.job_id))throw fail();
   appPhase=j.state;return r;
  }
  if(name==="advance_reviewed_reel_work"){
   if(!exact(args,["p_post","p_fence","p_expected","p_next","p_value","p_extra"])||args.p_post!==pin.post_id||args.p_fence!==row.fence||args.p_expected!==appPhase)throw fail();
   const a=args.p_expected,b=args.p_next,v=args.p_value,e=args.p_extra;
   const allowed=
    (pin.mode==="upload"&&a==="claimed"&&b==="creating"&&row.phase==="bound"&&v===pin.source_sha256&&e===null)||
    (pin.mode==="upload"&&a==="creating"&&b==="issued"&&row.phase==="issued"&&v===row.upload_id&&e===null)||
    (pin.mode==="upload"&&a==="issued"&&b==="transferring"&&row.phase==="issued"&&v===null&&e===null)||
    (a==="transferring"&&b==="transferred"&&["transferred","asset_confirmed"].includes(row.phase)&&v===null&&e===null)||
    (pin.mode==="moderation"&&a==="transferred"&&b==="moderation_creating"&&row.phase==="asset_confirmed"&&v===row.asset_id&&e===row.playback_id&&lastAsset?.assetId===v)||
    (pin.mode==="moderation"&&a==="moderation_creating"&&b==="moderation_submitted"&&row.phase==="job_acknowledged"&&v===row.job_id&&e===null)||
    (pin.mode==="moderation"&&a==="moderation_submitted"&&["human_review","flagged"].includes(b)&&lastModeration===b&&v===null&&e===null);
   if(!allowed)throw fail();const r=await appClient.rpc(name,args);if(r.error||r.data!==true)throw fail();appEffect=true;appPhase=b;return r;
  }
  if(name==="finalize_clean_reel_scan"){
   if(pin.mode!=="moderation"||appPhase!=="moderation_submitted"||lastModeration!=="machine_clean"||approval.auto_publish!==true||approval.publication_current!==true||
    !exact(args,["p_post","p_fence","p_asset","p_job"])||args.p_post!==pin.post_id||args.p_fence!==row.fence||args.p_asset!==row.asset_id||args.p_job!==row.job_id)throw fail();
   const r=await appClient.rpc(name,args);if(r.error||r.data!==true)throw fail();return r;
  }
  throw fail();
 }};
 try{
  await refresh();
  // Provider baseline is only a first defense; coordinator accounts all
  // outstanding org-wide liabilities atomically. Never rely on either
  // provider count or the worker ledger alone.
  if(pin.mode==="upload"&&(approval.provider_assets>=10||approval.provider_robots_units+1300>100000))throw fail();
  // Start is a one-use atomic owner authorization consume, even if its reply
  // is lost. Retire on every attempted open; do not reserve again or replay.
  started=true;row=checkedRow(await coordinator.openAuthorization(context),pin,approval,invocationId);authActive=true;
  if(pin.mode==="upload"){
   if(row.phase!=="reserved")throw fail();
   result=await runReviewedReelUpload({client,postId:pin.post_id,provider:guardedProvider,download:async lease=>{await refresh();await checked();if(lease.fence!==row.fence||lease.owner_id!==pin.owner_id||lease.source_id!==pin.source_id||lease.approved_sha256!==pin.source_sha256)throw fail();return download(lease)},inspect,assertCurrent:()=>time()});
  }else{
   // Must be same already-accounted reservation under fresh continuation;
   // no new slot or Robots reservation and never resume creating/moderating.
   if(!["transferring","transferred","asset_confirmed","job_acknowledged"].includes(row.phase))throw fail();
   result=await advanceReviewedReelModeration({client,postId:pin.post_id,provider:guardedProvider,allowAutomation:approval.auto_publish,assertCurrent:()=>time()});
  }
 }catch{result=burned||reconcile||appEffect?"requires_reconciliation":"held"}
 finally{
  lastGrant=null;lastAsset=null;
  if(started){try{if(await coordinator.retireAuthorization(context,{result,opened:authActive})!==true)result="requires_reconciliation"}catch{result="requires_reconciliation"}}
 }
 return result;
}
