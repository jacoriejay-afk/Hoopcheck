// Reviewed Test adapter only. This is not a retry utility. Inject a protected
// authenticated broker transaction plus a fixed Test provider transport.
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const casPattern=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/;
const digits=/^[1-9][0-9]{0,19}$/;
const closed = state=>Object.freeze({state});
export function createRecoveryProviderCreate({pin,commitExact,postToFixedTestProvider,assertCurrent,now=Date.now}={}){
 if(!pin||pin.reel!=="00000000-0000-4000-8000-000000000900"||pin.project!=="fake-mux-test"||
  !uuid.test(pin.fence??"")||pin.fence==="00000000-0000-4000-8000-000000000901"||!casPattern.test(pin.cas??"")||
  !digits.test(pin.run??"")||["51000000901","51000000902","51000000903"].includes(pin.run)||
  !/^[a-f0-9]{40}$/.test(pin.workflowSha??"")||![commitExact,postToFixedTestProvider,assertCurrent,now].every(x=>typeof x==="function"))throw Error("Held");
 const exact=Object.freeze({...pin});
 let started=false;
 return Object.freeze({async execute(){
  if(started)return closed("reconcile_only");
  if(assertCurrent()!==true)return closed("pre_provider_held");
  started=true;
  let receipt;
  try{receipt=await commitExact(exact);}catch{return closed("commit_outcome_unknown_reconcile_only");}
  if(receipt===null)return closed("commit_denied_reconcile_only");
  const current=now();
  if(receipt?.state!=="provider_create_committed_once"||receipt.reel!==exact.reel||receipt.fence!==exact.fence||
   receipt.run!==exact.run||receipt.workflowSha!==exact.workflowSha||receipt.priorCas!==exact.cas||!uuid.test(receipt.requestId??"")||
   !Number.isSafeInteger(receipt.sendBeforeMs)||receipt.sendBeforeMs<=current||receipt.sendBeforeMs>current+15000||assertCurrent()!==true)
   return closed("burned_before_provider_call_reconcile_only");
  let observed;
  try{
    // Last synchronous guard before handing off to exactly one transport call.
    // Transport must itself disallow redirects/retries and not hide ambiguity.
    if(now()>=receipt.sendBeforeMs||assertCurrent()!==true)return closed("burned_before_provider_call_reconcile_only");
    observed=await postToFixedTestProvider(Object.freeze({project:exact.project,requestId:receipt.requestId,sendBeforeMs:receipt.sendBeforeMs}));
  }catch{return closed("provider_outcome_unknown_reconcile_only");}
  if(!observed||observed.project!==exact.project||observed.requestId!==receipt.requestId||
   typeof observed.uploadId!=="string"||!/^[A-Za-z0-9_-]{8,120}$/.test(observed.uploadId))
   return closed("provider_outcome_unknown_reconcile_only");
  // Do not treat observation or self-reported ID as durable acceptance. A
  // separately verified exact provider lookup is required to settle the row.
  return Object.freeze({state:"provider_response_observed_verify_exact",requestId:receipt.requestId,uploadId:observed.uploadId});
 }});
}
