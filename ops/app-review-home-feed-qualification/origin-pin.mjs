// Exact two-stage origin approval. The runtime receives the PREapproval digest
// before deployment; the immutable permit binds the FINAL attestation digest,
// which includes the new deployment ID and that very same preapproval digest.
// Never allow an alias, unsigned JSON, or a previously reviewed dark build alone.
import {createHash} from 'node:crypto';
const ENV_ID='32702899597', ENV_PATH='/environments/hoopcheck-app-review-isolated';
const PROJECT='oibsppyngtbfaitlxlvl', TEAM='team_0qCKtROqKm5CDZQcPw2IKPUt';
const VERCEL_PROJECT='prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz';
const ALIAS='hoopcheck-app-review-isolated-preview-hoopcheck.vercel.app';
const DARK='dpl_HJixjcK6wj4V7JY32i9LtGfCBBA8';
const SHA256=/^[a-f0-9]{64}$/, SHA1=/^[a-f0-9]{40}$/;
const DEPLOYMENT=/^dpl_[A-Za-z0-9]{12,64}$/;
const check=v=>{if(!v)throw Error('Exact isolated App Review API origin held');};
const validSha1=v=>typeof v==='string'&&SHA1.test(v)&&v!=='0'.repeat(40);
const validDeployment=v=>typeof v==='string'&&DEPLOYMENT.test(v);
const validDigest=v=>typeof v==='string'&&SHA256.test(v)&&v!=='0'.repeat(64);
const exactKeys=(v,keys)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys.slice().sort().join(',');
const hash=(algorithm,bytes)=>createHash(algorithm).update(bytes).digest('hex');
const canonical=v=>JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))));
export const approvalDigest=v=>hash('sha256',canonical(v));
function canonicalOrigin(s){
 check(typeof s==='string'&&s.length<=253);
 const u=new URL(s);
 check(u.protocol==='https:'&&u.origin===s&&!u.username&&!u.password&&!u.port&&u.hostname===ALIAS);
 return s;
}
const preFields=['version','origin','testProject','githubEnvironmentId','vercelTeamId','vercelProjectId','sourceRevision','sourceManifestSha256','sourceManifestSha1','publishableKeySha256','serviceKeySha256'];
const finalFields=['version','origin','preapprovalSha256','runtimePreapprovalSha256','deploymentId','deploymentHost','sourceManifestSha256','publishableKeySha256','serviceKeySha256','configurationEvidenceSha256','configurationReviewed','exclusiveAliasWriterReviewed'];
function parsePacket(s,fields){
 check(typeof s==='string'&&s.length<=8192);
 const p=JSON.parse(s);check(exactKeys(p,fields)&&p.version===1&&s===canonical(p));
 return p;
}
function verifyPackets(origin,pre,final,approvalSha256){
 check(pre.origin===origin&&pre.testProject===PROJECT&&pre.githubEnvironmentId===ENV_ID&&
  pre.vercelTeamId===TEAM&&pre.vercelProjectId===VERCEL_PROJECT&&validSha1(pre.sourceRevision)&&validSha1(pre.sourceManifestSha1)&&
  [pre.sourceManifestSha256,pre.publishableKeySha256,pre.serviceKeySha256].every(validDigest)&&pre.publishableKeySha256!==pre.serviceKeySha256);
 const expected=approvalDigest(pre);
 check(final.origin===origin&&final.preapprovalSha256===expected&&final.runtimePreapprovalSha256===expected&&
  final.sourceManifestSha256===pre.sourceManifestSha256&&final.publishableKeySha256===pre.publishableKeySha256&&final.serviceKeySha256===pre.serviceKeySha256&&
  validDeployment(final.deploymentId)&&final.deploymentId!==DARK&&
  typeof final.deploymentHost==='string'&&/^hoopcheck-app-review-isolated-[a-z0-9]+-hoopcheck\.vercel\.app$/.test(final.deploymentHost)&&
  final.deploymentHost!==ALIAS&&validDigest(final.configurationEvidenceSha256)&&
  final.configurationReviewed===true&&final.exclusiveAliasWriterReviewed===true&&validDigest(approvalSha256)&&approvalDigest(final)===approvalSha256);
 return expected;
}
const aliasPath='/v4/aliases/'+ALIAS+'?projectId='+VERCEL_PROJECT+'&teamId='+TEAM;
const deploymentPath=id=>'/v13/deployments/'+id+'?teamId='+TEAM;
const projectPath='/v9/projects/'+VERCEL_PROJECT+'?teamId='+TEAM;
const manifestPath=(id,sha1)=>'/v8/deployments/'+id+'/files/'+sha1+'?teamId='+TEAM;
function assertAlias(a,final){
 check(a?.alias===ALIAS&&a.projectId===VERCEL_PROJECT&&a.deploymentId===final.deploymentId&&
  (a.deployment===undefined||a.deployment?.id===final.deploymentId&&a.deployment?.url===final.deploymentHost)&&
  a.redirect===null&&a.deletedAt===null);
}
async function verifyLive(get,pre,final){
 check(typeof get==='function');
 const [a,d,p,f]=await Promise.all([get(aliasPath),get(deploymentPath(final.deploymentId)),get(projectPath),get(manifestPath(final.deploymentId,pre.sourceManifestSha1))]);
 assertAlias(a,final);
 const projectId=d?.projectId??d?.project?.id;
 check(d?.id===final.deploymentId&&d.url===final.deploymentHost&&projectId===VERCEL_PROJECT&&
  (d.projectId===undefined||d.projectId===VERCEL_PROJECT)&&(d.project===undefined||d.project?.id===VERCEL_PROJECT)&&
  d.target===null&&d.readyState==='READY');
 check(p?.id===VERCEL_PROJECT&&p.accountId===TEAM&&p.name==='hoopcheck-app-review-isolated'&&
  p.ssoProtection?.enabled===true&&p.ssoProtection?.deploymentType==='all'&&p.link==null);
 check(typeof f?.data==='string'&&f.data.length<=524288&&/^[A-Za-z0-9+/]+={0,2}$/.test(f.data));
 const bytes=Buffer.from(f.data,'base64');
 check(bytes.toString('base64')===f.data&&hash('sha1',bytes)===pre.sourceManifestSha1&&hash('sha256',bytes)===pre.sourceManifestSha256);
 const m=JSON.parse(bytes.toString('utf8'));
 check(m.kind==='review-api-only-source'&&m.sourceRevision===pre.sourceRevision&&m.deploymentAuthorized===false);
 // Re-read the live mutable alias last (not merely the immutable deployment's
 // historical aliases). Any drift denies before reserve/arm/lease issuance.
 assertAlias(await get(aliasPath),final);
}
export async function readProtectedOriginPin(get,environmentPath,environmentId,getVercel){
 check(typeof get==='function'&&environmentId===ENV_ID&&environmentPath===ENV_PATH);
 const names=['HC_APP_REVIEW_API_ORIGIN','HC_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256','HC_APP_REVIEW_ORIGIN_PREAPPROVAL','HC_APP_REVIEW_FINAL_DEPLOYMENT_ATTESTATION'];
 const resources=await Promise.all(names.map(name=>get(environmentPath+'/variables/'+name)));
 check(resources.every((r,i)=>r?.name===names[i]&&typeof r.value==='string'));
 const origin=canonicalOrigin(resources[0].value),approvalSha256=resources[1].value;
 const pre=parsePacket(resources[2].value,preFields),final=parsePacket(resources[3].value,finalFields);
 const preapprovalSha256=verifyPackets(origin,pre,final,approvalSha256);
 await verifyLive(getVercel,pre,final);
 return Object.freeze({environmentId,origin,approvalSha256,preapprovalSha256,deploymentId:final.deploymentId});
}
export function requireExactApprovedOrigin(record,pin){
 check(record?.originReviewed===true&&pin?.environmentId===ENV_ID&&validDeployment(pin.deploymentId)&&
  pin.deploymentId!==DARK&&validDigest(pin.preapprovalSha256)&&validDigest(record.originApprovalSha256)&&
  record.originApprovalSha256===pin.approvalSha256&&canonicalOrigin(record.apiOrigin)===canonicalOrigin(pin.origin));
 return pin.origin;
}
