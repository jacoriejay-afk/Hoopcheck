// Parse an existing DB-issued Story clear authorization. This module cannot
// create a claim, permit, or provider request; no guessed scan ID or local
// self-approval. The isolated reader must bind it to the exact requested job
// and permit using the existing supplemental_current locks.
import {validateMachineScanClaim} from "../../scripts/run-story-video-machine-scan.mjs";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
export const STORY_CLEAR_ADMISSION_SQL="select hoopcheck_story_inspection.read_existing_supplemental_clear_claim($1::uuid,$2::uuid) as admission";
export const STORY_CLEAR_BUDGET_BEGIN_SQL="select hoopcheck_story_inspection.begin_supplemental_clear_budgeted($1::uuid,$2::uuid,$3::uuid,$4::text) as accepted";
export function parseExistingStoryClearAdmission(raw,job,permitId,requested,now=Date.now){
 try{
  if(!uuid.test(job??"")||!uuid.test(permitId??"")||typeof now!=="function"||raw?.permit_id!==permitId)return null;
  const claim=validateMachineScanClaim(raw.claim);
  if(claim.job_id!==job||claim.audio||!Number.isSafeInteger(raw.max_requests)||raw.max_requests<1||raw.max_requests>481||
     typeof raw.permit_expires_at!=="string")return null;
  const expiry=Date.parse(raw.permit_expires_at),claimExpiry=Date.parse(claim.expires_at),time=now();
  if(!Number.isFinite(expiry)||!Number.isFinite(time)||expiry<=time||expiry>claimExpiry)return null;
  const maxRequests=requested===undefined?raw.max_requests:requested;
  const minRequests=Math.min(240,Math.ceil((claim.duration_ms+250)/250))+1;
  if(!Number.isSafeInteger(maxRequests)||maxRequests<minRequests||maxRequests>raw.max_requests)return null;
  // Identity contains ONLY fields compared by the actual native broker and
  // the worker. Expiry is a separate role-channel fence, not an identity key.
  const identity=Object.freeze({permit_id:permitId,job_id:claim.job_id,scan_id:claim.scan_id,fence:claim.fence,
    video_sha256:claim.video_sha256,thumbnail_sha256:claim.thumbnail_sha256,source_sha256:claim.source_sha256});
  const approval=Object.freeze({scope:"story-supplemental-review",job_id:claim.job_id,scan_id:claim.scan_id,
    video_sha256:claim.video_sha256,permit_id:permitId,max_requests:maxRequests,expires_at:raw.permit_expires_at});
  return Object.freeze({claim,identity,approval,pin:Object.freeze({...identity,expires_at:raw.permit_expires_at})});
 }catch{return null;}
}
export async function readExistingStoryClearAdmission({job,permitId,requested,query,now=Date.now}={}){
 if(!uuid.test(job??"")||!uuid.test(permitId??"")||typeof query!=="function")return null;
 try{
  const result=await query(STORY_CLEAR_ADMISSION_SQL,[job,permitId]);
  return Array.isArray(result?.rows)&&result.rows.length===1?parseExistingStoryClearAdmission(result.rows[0]?.admission,job,permitId,requested,now):null;
 }catch{return null;}
}
