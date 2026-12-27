// Exact preparation only; no sixth effect, generic claim or completion.
import {deletionSteps} from "../../lib/server/account-deletion-orchestrator.ts";
const RECEIPTS=Object.freeze(["approved_full_deletion_scope","completion_contact_captured","full_account_write_freeze_verified","auth_sessions_absent_and_login_blocked","lawful_billing_retention_proof_verified"]);
export const STEPS=Object.freeze(deletionSteps.slice(0,RECEIPTS.length).map((step,i)=>Object.freeze([step,RECEIPTS[i]])));
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
export const POLICY="hoopcheck-deletion-v1-owner-approved";
export async function runExactPreparation({scope,claim,read,checkpoint,effects,guard,now=Date.now}){
 if(!scope||!UUID.test(scope.requestId)||!UUID.test(scope.ownerId)||!Array.isArray(effects)||effects.length!==5||effects.some(x=>typeof x!=="function"))throw Error("Preparation scope held.");
 const c=await claim();
 if(!c||c.requestId!==scope.requestId||c.ownerId!==scope.ownerId||c.policyVersion!==POLICY||!UUID.test(c.fence)||!Array.isArray(c.completed)||c.completed.length!==0)throw Error("Exact preparation claim held.");
 async function readPrefix(lease,n){
  const actual=await read(lease);
  if(!actual||actual.next_step!==n+1||!Number.isFinite(Date.parse(actual.lease_until))||Date.parse(actual.lease_until)<=now()||
     !Array.isArray(actual.receipts)||actual.receipts.length!==n||
     !actual.receipts.every((x,i)=>x?.step===i+1&&x.receipt===STEPS[i][1]))throw Error("Exact preparation receipt held.");
 }
 const leaseAt=n=>Object.freeze({requestId:c.requestId,ownerId:c.ownerId,fence:c.fence,policyVersion:POLICY,completed:Object.freeze(STEPS.slice(0,n).map(x=>x[0]))});
 for(let i=0;i<STEPS.length;i++){
  const lease=leaseAt(i),[step,receipt]=STEPS[i];
  await readPrefix(lease,i);await guard(lease,i>=3);
  const result=await effects[i](lease,lease.requestId+":"+step);
  if(result?.confirmed!==true||result.receipt!==receipt)throw Error("Preparation effect held.");
  await guard(lease,i>=2);
  if(await checkpoint(lease,step,receipt)!==true)throw Error("Preparation checkpoint held.");
  // No retry/replay on uncertain checkpoint. Only actual durable readback
  // authorizes the next prefix; this never manufactures a receipt.
  await readPrefix(leaseAt(i+1),i+1);
 }
 return Object.freeze({state:"prepared_step6",receipts:5});
}
