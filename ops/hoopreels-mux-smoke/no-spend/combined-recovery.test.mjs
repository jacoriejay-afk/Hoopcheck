import test from 'node:test';
import assert from 'node:assert/strict';
import {createReviewedReelProvider} from './worker-candidate/lib/hoopreels/reviewed-media-worker.mjs';
import {makeMuxRecoveryCoordinator as make} from './recovery-coordinator.mjs';
const actual={createReviewedReelProvider};
const u=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const project='synthetic_recovery_project',provider='fake-mux-test',reel='00000000-0000-4000-8000-000000000900';
const launchRun='59900000123',launchSha='a'.repeat(40),cleanupRun='59900000124',cleanupSha='b'.repeat(40);
const fence=u(1),epoch=u(2),requestId=u(3),version=u(4),objectId=u(5);
const uploadId='upload-reviewed-123',assetId='asset-reviewed-123',playbackId='playback-signed-123',moderationId='rjob_moderated123';
const exact={project,provider,reel,fence,epoch,launchRun,launchSha},cas='2026-12-21T11:20:00.043011Z';
const env={HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED:'true',HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED:'true',HOOPREELS_DIRECT_MUX_BUDGET_APPROVED:'true',HOOPREELS_ISOLATED_APPROVED_DIRECT_REEL_ID:reel,HOOPREELS_ISOLATED_AUTO_PUBLISH:'false',HOOPREELS_MUX_REVIEWED_UPLOAD_HOSTS:'upload.synthetic.invalid',MUX_TOKEN_ID:'fake-only',MUX_TOKEN_SECRET:'fake-only'};
function rig(o={}){
 const clock=Date.now(),expiresAt=Math.floor(clock/1000)+60;
 const calls=[],post=()=>calls.filter(x=>x==='provider-post').length;
 let assets,liveUpload,burned=false,stopped=false,processed=false,accepted=false,withdrawn=false,muxAbsent=false,witnessRef=false;
 const owned={...exact,testOnly:true,retiredFence:u(66),legacyRun:'51000000903',stopTask:'test-stop-789',cleanupRun,cleanupSha,
  draft:u(7),owner:u(8),objectId,version,digest:'c'.repeat(64),expiresAt,publicationOff:true};
 const readCloseReady=async()=>({...owned,processingOff:stopped,newWorkOff:stopped,activePermit:false,withdrawn,providerDisposition:muxAbsent?'absent-confirmed':processed?'exact-terminal-asset':!burned?'never-dispatched':null,
  nativeNeverDispatchProof:!burned,providerDispositionReceipt:muxAbsent||!burned?u(999):null,requestId:accepted?requestId:null,
  uploadId:accepted?uploadId:null,assetId:processed?assetId:null,playbackId:processed?playbackId:null,moderationId:processed?moderationId:null,cleanupFence:u(60),
  actualProcessingVerified:processed,aiModerationVerified:processed,signedPlaybackVerified:processed,rawReady:muxAbsent||!burned});
 const opts={pin:{...exact,cas},stageFence:async()=>({...exact,state:'exact_prepared',fixtureAndSignedSessionsVerified:true,independentStopReady:true,independentCleanupReady:true}),
  launch:{assertCurrent:()=>!stopped,now:()=>clock,
   async commitExact(){calls.push('durable-burn');if(burned)return null;burned=true;if(o.commitLost)throw Error('closed');return {state:'provider_create_committed_once',reel,fence,run:launchRun,workflowSha:launchSha,requestId,priorCas:cas,sendBeforeMs:clock+10000};},
   async postToFixedTestProvider(p){const worker=actual.createReviewedReelProvider({env:{...env},subjectKind:'direct_draft',
    protectedRecovery:{requestId:p.requestId,reel,project,provider,sendBeforeMs:p.sendBeforeMs,assertCurrent:()=>!stopped},
    async fetcher(url,opt){assert.equal(url,'https://api.synthetic.invalid/video/v1/uploads');assert.equal(opt.method,'POST');assert.equal(opt.redirect,'error');calls.push('provider-post');
      const settings=JSON.parse(opt.body).new_asset_settings;assert.equal(settings.passthrough,requestId);
      liveUpload={id:uploadId,status:'waiting',timeout:600,test:true,new_asset_settings:settings,url:'https://upload.synthetic.invalid/fake-only'};
      if(o.providerLost)throw Error('lost after fake provider accepted');return Response.json({data:liveUpload});}});
    const data=await worker.create(reel);return {project:provider,requestId,uploadId:data.uploadId};}
  },
  correlation:{now:()=>clock+1000,readBurn:async()=>burned?{project,provider,requestId,fence,reservedAtMs:clock,sendBeforeMs:clock+10000,reconcileUntilMs:clock+300000}:null,
   readTestIdentity:async()=>({environmentId:provider,environmentType:'development',environmentName:'Synthetic Mux Test'}),
   readVerifiedEvents:async()=>liveUpload&&!o.noEvent?[{project,provider,verified:true,projectionVersion:1,requestId,type:'video.upload.created',eventId:'event-verified-123',uploadId,createdAt:new Date(clock).toISOString()}]:[],
   getDirectUpload:async(id)=>{calls.push('provider-get');assert.equal(id,uploadId);return liveUpload;}},
  readStatus:async()=>({...exact,state:accepted?'provider_acceptance_verified':burned?'commit_burned_provider_outcome_unknown':'pre_provider_not_committed',requestId:burned?requestId:null,uploadId:accepted?uploadId:null}),
  persistVerifiedProviderWitness:async w=>{assert.equal(w.uploadId,uploadId);assert.equal(w.requestId,requestId);assert.equal(w.url,undefined);calls.push('persist-witness');witnessRef=true;return u(80);},
  settleWitnessRef:async (id,req)=>{assert.equal(id,u(80));assert.equal(req,requestId);assert.ok(witnessRef);calls.push('settle-acceptance');accepted=true;return true;},
  // This adapter is deliberately simulated; native transfer/moderation/playback
  // CAS and verified withdrawals need their own full protected integration.
  advanceExactVerifiedUpload:async v=>{assert.ok(accepted);assert.equal(v.requestId,requestId);assert.equal(v.uploadId,uploadId);calls.push('process-exact');processed=true;return {...exact,requestId,uploadId,state:'exact_processing_verified'};},
  readClosureProof:async(mode)=>{if(mode==='expiry-stop')return {verified:true,mode,project,epoch,reel,fence,task:owned.stopTask,launchRun,launchSha,expiresAt};
   return {verified:true,mode,project,epoch,reel,fence,run:cleanupRun,sha:cleanupSha,adminBypass:false,startsAt:expiresAt,endsAt:expiresAt+80};},
  readCloseReady,
  closure:{now:()=>expiresAt+1,read:async(proof)=>{const r=await readCloseReady();if(o.assetDrift&&proof.mode==='mux-cleanup')r.assetId='unrelated-asset';return r;},
   apply:async(mode,p)=>{calls.push(mode);if(mode==='expiry-stop'){stopped=true;withdrawn=processed||!burned;return {epoch,fence,reel,mode,state:'confirmed',processingOff:true,newWorkOff:true,publicationOff:true};}
    if(mode==='mux-cleanup'){assert.equal(p.assetId,assetId);muxAbsent=true;return {epoch,fence,reel,mode,state:'confirmed',assetId,providerAbsent:true};}
    assert.equal(p.version,version);return {epoch,fence,reel,mode,state:'confirmed',version,storageAbsent:true};}}
 };
 return {r:make(opts),post,calls};
}
test('actual protected provider adapter -> actual witness -> native receipt seam -> actual closure guards',async()=>{const {r,post,calls}=rig();assert.equal((await r.launchOnce()).state,'provider_response_observed_verify_exact');assert.equal((await r.processVerifiedOnce()).state,'exact_processing_verified');assert.equal((await r.reconcileAndClose()).state,'exact_closure_verified');assert.equal(post(),1);assert.deepEqual(calls,['durable-burn','provider-post','provider-get','persist-witness','settle-acceptance','process-exact','expiry-stop','mux-cleanup','storage-cleanup']);assert.equal((await r.launchOnce()).state,'held_exact_reconciliation_needed');});
test('provider-response-loss with exact independent evidence uses the same upload, never another POST',async()=>{const {r,post,calls}=rig({providerLost:true});assert.equal((await r.launchOnce()).state,'provider_outcome_unknown_reconcile_only');assert.equal((await r.processVerifiedOnce()).state,'exact_processing_verified');assert.equal((await r.reconcileAndClose()).state,'exact_closure_verified');assert.equal(post(),1);assert.equal(calls.filter(x=>x==='settle-acceptance').length,1);});
test('no event after provider-response loss: stop only, no transfer or deletion or upload retry',async()=>{const {r,post,calls}=rig({providerLost:true,noEvent:true});await r.launchOnce();assert.equal((await r.processVerifiedOnce()).state,'held_exact_reconciliation_needed');assert.equal((await r.reconcileAndClose()).state,'provider_unknown_stopped_no_delete_no_retry');await r.launchOnce();assert.equal(post(),1);assert.deepEqual(calls,['durable-burn','provider-post','expiry-stop']);});
test('lost broker response: conservative stop, no POST, no raw deletion',async()=>{const {r,post,calls}=rig({commitLost:true});assert.equal((await r.launchOnce()).state,'commit_outcome_unknown_reconcile_only');assert.equal((await r.reconcileAndClose()).state,'provider_unknown_stopped_no_delete_no_retry');assert.equal(post(),0);assert.deepEqual(calls,['durable-burn','expiry-stop']);});
test('asset drift between settled lifecycle and cleanup does not delete unrelated assets',async()=>{const {r,calls}=rig({assetDrift:true});await r.launchOnce();await r.processVerifiedOnce();assert.equal((await r.reconcileAndClose()).state,'held_exact_reconciliation_needed');assert.ok(!calls.includes('mux-cleanup'));assert.ok(!calls.includes('storage-cleanup'));});
