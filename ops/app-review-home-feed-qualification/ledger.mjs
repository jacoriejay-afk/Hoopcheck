// Source-review database ledger adapter. The separately authorized exact
// ledger install and independently owner-issued permit must already exist.
// No connection creation, credential resolution, arbitrary SQL, or live CLI.
import {createHash} from 'node:crypto';
const PROJECT='oibsppyngtbfaitlxlvl';
const SQL_BLOB='7759e322cd5664921f5023abc9e3af6aa402cba7';
const SHA256=/^[a-f0-9]{64}$/;
const SHA=/^[a-f0-9]{40}$/;
const UUID=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;
const check=v=>{if(!v)throw Error('Exact App Review ledger held');};
const hash=s=>createHash('sha256').update(s).digest('hex');
const manifestHash=m=>hash(JSON.stringify(Object.fromEntries(Object.entries(m).sort(([a],[b])=>a.localeCompare(b)))));
const validate=i=>check(i?.project===PROJECT&&i.sqlBlob===SQL_BLOB&&UUID.test(i.permit)&&SHA.test(i.revision)&&SHA256.test(i.manifestSha256)&&/^[1-9][0-9]{0,19}$/.test(i.run)&&i.environmentId==='32702899597'&&new Date(i.expiresAt).toISOString()===i.expiresAt);
const where=`permit=$1::uuid AND project=$2 AND sql_blob=$3 AND run_id=$4 AND revision=$5 AND environment_id=$6 AND manifest_sha256=$7 AND expires_at=$8::timestamptz`;
const args=i=>[i.permit,i.project,i.sqlBlob,i.run,i.revision,i.environmentId,i.manifestSha256,i.expiresAt];
const snapshotOk=s=>SHA256.test(s?.ordinarySha256)&&SHA256.test(s?.registrySha256);
const schema='hoopcheck_app_review_qualification.permit';
async function lockExact(tx,i){
 validate(i);
 const rows=await tx.unsafe(`SELECT permit::text,project,sql_blob AS "sqlBlob",run_id AS run,revision,environment_id AS "environmentId",
 expires_at AS "expiresAt",manifest_sha256 AS "manifestSha256",manifest,owner_approval_sha256 AS "ownerApprovalSha256",
 owner_approved_dormant AS "ownerApprovedDormant",restoration_reviewed AS "restorationReviewed",restoration_mode AS "restorationMode",
 restoration_sha256 AS "restorationSha256",reviewer_session::text AS "reviewerSession",observer_session::text AS "observerSession",generation,key_isolation_reviewed AS "keyIsolationReviewed",key_isolation_sha256 AS "keyIsolationSha256",generation_key_sha256 AS "generationKeySha256",api_origin AS "apiOrigin",origin_reviewed AS "originReviewed",origin_approval_sha256 AS "originApprovalSha256",enrollment_expires_at AS "enrollmentExpiresAt",stage,
 ordinary_before_sha256 AS "ordinaryBeforeSha256",registry_before_sha256 AS "registryBeforeSha256",
 ordinary_armed_sha256 AS "ordinaryArmedSha256",registry_armed_sha256 AS "registryArmedSha256",
 reserved_at IS NOT NULL AS "oneUseBurned",restored_kind AS "restoredKind"
 FROM ${schema} WHERE ${where} FOR UPDATE`,args(i));
 check(rows.length===1);const r=rows[0];r.expiresAt=new Date(r.expiresAt).toISOString();
 for(const k of Object.keys(i))check(r[k]===i[k]);
 check(r.ownerApprovedDormant===true&&r.restorationReviewed===true&&r.keyIsolationReviewed===true&&SHA256.test(r.keyIsolationSha256)&&r.originReviewed===true&&SHA256.test(r.originApprovalSha256)&&r.restorationMode==='dormant_exact_cohort'&&manifestHash(r.manifest)===i.manifestSha256&&r.restorationSha256===r.manifest.restorationSha256);
 return r;
}
async function patch(tx,i,from,clauses,params){
 const rows=await tx.unsafe(`UPDATE ${schema} SET ${clauses} WHERE ${where} AND stage=$9 RETURNING permit::text`,[...args(i),from,...params]);
 return rows.length===1&&rows[0].permit===i.permit;
}
export const exactHomeFeedLedger=Object.freeze({
 lockExact,
 // Independent owner-review receipt digest is verified by the protected
 // workflow adapter BEFORE this function. It is not a self-issued flag.
 async reserve(tx,i,{ownerApprovalSha256,baseline,reviewerSession,observerSession}){
  const r=await lockExact(tx,i);
  check(r.stage==='approved'&&r.ownerApprovalSha256===ownerApprovalSha256&&SHA256.test(ownerApprovalSha256)&&
    r.reviewerSession===reviewerSession&&r.observerSession===observerSession&&snapshotOk(baseline)&&
    baseline.hookMd5==='8da58c8031c69fbb733eb2d804921bb0'&&!baseline.homeRpc&&!baseline.homeRole);
  return patch(tx,i,'approved',"stage='reserved',reserved_at=clock_timestamp(),ordinary_before_sha256=$10,registry_before_sha256=$11",[baseline.ordinarySha256,baseline.registrySha256]);
 },
 // Only after exact #1992 postimage verification, same transaction as
 // the scoped DDL/enrollment. No arbitrary-permit or digest replacement.
 async markArmed(tx,i,{armed}){
  const r=await lockExact(tx,i);check(r.stage==='reserved'&&snapshotOk(armed)&&armed.homeRpc&&armed.homeRole&&armed.hookMd5!=='8da58c8031c69fbb733eb2d804921bb0');
  return patch(tx,i,'reserved',"stage='armed',armed_at=clock_timestamp(),ordinary_armed_sha256=$10,registry_armed_sha256=$11",[armed.ordinarySha256,armed.registrySha256]);
 },
 async markDark(tx,i){
  const r=await lockExact(tx,i);check(r.stage==='armed');
  return patch(tx,i,'armed',"stage='darkened',darkened_at=clock_timestamp()",[]);
 },
 async sealRestored(tx,i,kind){
  check(['no_arm','dormant'].includes(kind));const r=await lockExact(tx,i);
  check(r.stage===(kind==='no_arm'?'reserved':'darkened'));
  return patch(tx,i,r.stage,"stage='restored',restored_at=clock_timestamp(),restored_kind=$10",[kind]);
 }
});
