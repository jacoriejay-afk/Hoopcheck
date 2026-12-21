import {createRecoveryProviderCreate} from './recovery-provider-create.mjs';
import {makeExactMuxUploadWitness} from './mux-exact-upload-witness.mjs';
import {recoveryClosureFence} from './recovery-closure-fence.mjs';

const test='synthetic_recovery_project',provider='fake-mux-test',kind='mux-upload-created-plus-exact-get-v1';
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const sha=/^[a-f0-9]{40}$/;
const ok=(v,re)=>typeof v==='string'&&re.test(v);
const result=state=>Object.freeze({state});
const eq=(a,b,ks)=>a&&b&&ks.every(k=>a[k]===b[k]);
const readStatusKeys=['epoch','reel','launchRun','launchSha','fence','project','provider'];
const hold=result('held_exact_reconciliation_needed');
/**
 * Source-only composition; all dependencies must be fixed adapters, not
 * arbitrary callbacks sourced from request input. No network transports are
 * installed by this composition. It supplies no database or provider authority.
 */
export function makeMuxRecoveryCoordinator({pin,stageFence,launch,correlation,closure,readStatus,
  persistVerifiedProviderWitness,settleWitnessRef,readClosureProof,readCloseReady,advanceExactVerifiedUpload}={}){
  if(pin?.project!==test||pin?.provider!==provider||![pin.epoch,pin.reel,pin.fence].every(v=>ok(v,uuid))||
   !ok(pin.launchSha,sha)||![[stageFence],[readStatus],[persistVerifiedProviderWitness],[settleWitnessRef],[readClosureProof],[readCloseReady],[advanceExactVerifiedUpload]].flat().every(f=>typeof f==='function'))
   throw Error('Missing fixed recovery adapters');
  const exact=Object.freeze(Object.fromEntries(readStatusKeys.map(k=>[k,pin[k]])));
  const creator=createRecoveryProviderCreate({...launch,pin:{reel:pin.reel,run:pin.launchRun,workflowSha:pin.launchSha,cas:pin.cas,fence:pin.fence,project:provider}});
  const readWitness=makeExactMuxUploadWitness(correlation);
  const status=async()=>{
    const q=await readStatus(exact);
    if(!eq(q,exact,readStatusKeys))throw Error('Held');
    return Object.freeze({...q});
  };
  const closeReady=async(accepted,expected)=> {
    const r=await readCloseReady(exact);
    if(!eq(r,exact,readStatusKeys)||r.withdrawn!==true||r.processingOff!==true||r.newWorkOff!==true||r.activePermit!==false)
      throw Error('Held');
    if(accepted){
      if(!eq(r,expected,['requestId','uploadId'])||r.actualProcessingVerified!==true||r.aiModerationVerified!==true||
         r.signedPlaybackVerified!==true||r.providerDisposition!=='exact-terminal-asset')throw Error('Held');
    }else if(r.providerDisposition!=='never-dispatched'||r.nativeNeverDispatchProof!==true||!ok(r.providerDispositionReceipt,uuid)){
      throw Error('Held');
    }
    return r;
  };
  async function close(mode,expected){
    const p=await readClosureProof(mode,exact);
    if(p?.epoch!==exact.epoch||p.fence!==exact.fence||p.reel!==exact.reel)throw Error('Held');
    const anchors=mode==='mux-cleanup'?['uploadId','assetId','moderationId','playbackId','cleanupFence','version']:
      mode==='storage-cleanup'?['providerDisposition','providerDispositionReceipt','version']:[];
    const applyClosure=recoveryClosureFence({...closure,read:async proof=>{
      const row=await closure.read(proof);
      if(!eq(row,exact,['epoch','fence','reel','project','provider'])||(anchors.length&&!eq(row,expected,anchors)))throw Error('Held');
      return row;
    }});
    const x=await applyClosure(mode,p);
    if(x.epoch!==exact.epoch||x.state!=='confirmed')throw Error('Held');
  }
  let launchStarted=false,launchInFlight=false,reconciling=false,processingStarted=false,processingInFlight=false;
  async function reconcileReceipt(d){
    const verified=await readWitness();
    if(verified.state!=='verified_exact_upload'||verified.kind!==kind||verified.project!==test||
       verified.provider!==provider||verified.fence!==exact.fence||verified.requestId!==d.requestId)return null;
    const witnessRef=await persistVerifiedProviderWitness(verified,exact);
    if(!ok(witnessRef,uuid))return null;
    const latched=await settleWitnessRef(witnessRef,verified.requestId,exact);
    const accepted=await status();
    return [true,false].includes(latched)&&accepted.state==='provider_acceptance_verified'&&
      eq(accepted,verified,['requestId','uploadId'])?accepted:null;
  }
  return Object.freeze({
    async launchOnce(){
     if(arguments.length||launchStarted||reconciling||processingInFlight)return hold;
     launchStarted=true;launchInFlight=true;
     try{
      const v=await stageFence(exact);
      if(!eq(v,exact,readStatusKeys)||v.state!=='exact_prepared'||
         v.fixtureAndSignedSessionsVerified!==true||v.independentStopReady!==true||v.independentCleanupReady!==true)return hold;
      const old=await status();
      if(old.state!=='pre_provider_not_committed')return hold;
      // Only this entry can attempt mutation. Reconcile has no call to creator.
      const outcome=await creator.execute();
      return result(outcome.state);
     }catch{return hold;}
     finally{launchInFlight=false;}
    },
    async processVerifiedOnce(){
     if(arguments.length||processingStarted||processingInFlight||launchInFlight||reconciling||launch.assertCurrent()!==true)return hold;
     processingInFlight=true;
     try {
      let d=await status();
      if(d.state==='commit_burned_provider_outcome_unknown')d=await reconcileReceipt(d);
      if(d?.state!=='provider_acceptance_verified'||!ok(d.requestId,uuid)||typeof d.uploadId!=='string')return hold;
      // The protected worker continuation must independently enforce native
      // one-use state/CAS for transfer and moderation; it cannot create an
      // upload, and gets no authority from an in-memory provider response.
      if(launch.assertCurrent()!==true)return hold;
      processingStarted=true;
      const v=await advanceExactVerifiedUpload(Object.freeze({requestId:d.requestId,uploadId:d.uploadId,...exact}));
      return eq(d,v,['requestId','uploadId',...readStatusKeys])&&v.state==='exact_processing_verified'?
       result('exact_processing_verified'):hold;
     }catch{return hold;}
     finally{processingInFlight=false;}
    },
    async reconcileAndClose(){
     if(arguments.length||reconciling||processingInFlight||launchInFlight)return hold;
     reconciling=true;
     try{
      let d=await status();
      if(d.state==='commit_burned_provider_outcome_unknown'){
        d=await reconcileReceipt(d);
        if(!d){
          await close('expiry-stop');
          return result('provider_unknown_stopped_no_delete_no_retry');
        }
      }
      if(!['provider_acceptance_verified','pre_provider_not_committed'].includes(d.state))return hold;
      await close('expiry-stop');
      const accepted=d.state==='provider_acceptance_verified';
      let ready=await closeReady(accepted,d);
      if(accepted){
        await close('mux-cleanup',ready);
        const after=await readCloseReady(exact);
        if(!eq(after,exact,readStatusKeys)||!eq(after,d,['requestId','uploadId'])||
           after.providerDisposition!=='absent-confirmed'||!ok(after.providerDispositionReceipt,uuid)||after.version!==ready.version)return hold;
        ready=after;
      }
      await close('storage-cleanup',ready);
      return result('exact_closure_verified');
     }catch{return hold;}
     finally{reconciling=false;}
    }
  });
}
