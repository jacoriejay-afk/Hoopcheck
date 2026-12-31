// v2 review-only origin binding. The historical alias-based collector and its
// #52939565013 evidence remain unchanged and cannot qualify this new artifact.
import {createHash} from 'node:crypto';
import {approvalDigest,hasAllDeploymentProtection,protectedRuntimeProbe} from './origin-pin.mjs';
export {protectedRuntimeProbe};
const ENV_ID='32702899597',ENV_PATH='/environments/hoopcheck-app-review-isolated';
const TEST='oibsppyngtbfaitlxlvl',TEAM='team_0qCKtROqKm5CDZQcPw2IKPUt',PROJECT='prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz';
const MODE='vercel-generated-deployment-v1';
const ALIAS='hoopcheck-app-review-isolated-preview-hoopcheck.vercel.app';
const OLD=new Set(['dpl_HJixjcK6wj4V7JY32i9LtGfCBBA8','dpl_GpQv7GPwv4mDfTcGrzGFqikq6Fvt']);
const check=v=>{if(!v)throw Error('Immutable App Review origin held');};
const digest=(a,b)=>createHash(a).update(b).digest('hex');
const valid=(v,n)=>typeof v==='string'&&new RegExp('^[a-f0-9]{'+n+'}$').test(v)&&v!=='0'.repeat(n);
const exact=(v,fields)=>v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===fields.slice().sort().join(',');
const canonical=v=>JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))));
const preFields=['version','originMode','testProject','githubEnvironmentId','vercelTeamId','vercelProjectId','sourceRevision','sourceManifestSha256','sourceManifestSha1','publishableKeySha256','serviceKeySha256'];
const targetFields=['version','preapprovalSha256','deploymentId','deploymentHost','origin'];
const finalFields=[...targetFields,'runtimePreapprovalSha256','sourceManifestSha256','publishableKeySha256','serviceKeySha256','configurationEvidenceSha256','configurationReviewed','immutableHostReviewed','readOnlyCredentialReviewed','readOnlyCredentialSha256'];
function packet(s,fields){
 check(typeof s==='string'&&s.length<=8192);
 const p=JSON.parse(s);check(exact(p,fields)&&p.version===2&&canonical(p)===s);
 return p;
}
function precheck(pre){
 check(exact(pre,preFields)&&pre.version===2&&pre.originMode===MODE&&pre.testProject===TEST&&pre.githubEnvironmentId===ENV_ID&&
  pre.vercelTeamId===TEAM&&pre.vercelProjectId===PROJECT&&valid(pre.sourceRevision,40)&&valid(pre.sourceManifestSha1,40)&&
  [pre.sourceManifestSha256,pre.publishableKeySha256,pre.serviceKeySha256].every(v=>valid(v,64))&&pre.publishableKeySha256!==pre.serviceKeySha256);
 return approvalDigest(pre);
}
function targetcheck(t,sha){
 check(t.version===2&&t.preapprovalSha256===sha&&typeof t.deploymentId==='string'&&/^dpl_[A-Za-z0-9]{12,64}$/.test(t.deploymentId)&&!OLD.has(t.deploymentId)&&
  typeof t.deploymentHost==='string'&&/^hoopcheck-app-review-isolated-[a-z0-9]+-hoopcheck\.vercel\.app$/.test(t.deploymentHost)&&t.deploymentHost!==ALIAS&&
  t.origin==='https://'+t.deploymentHost);
}
function paths(pre,target){
 return Object.freeze({deployment:'/v13/deployments/'+target.deploymentId+'?teamId='+TEAM,
  project:'/v9/projects/'+PROJECT+'?teamId='+TEAM,
  manifest:'/v8/deployments/'+target.deploymentId+'/files/'+pre.sourceManifestSha1+'?teamId='+TEAM});
}
function checkDeployment(d,t){
 check(d?.id===t.deploymentId&&d.url===t.deploymentHost&&(d.projectId??d.project?.id)===PROJECT&&
  (d.projectId===undefined||d.projectId===PROJECT)&&(d.project===undefined||d.project?.id===PROJECT)&&d.target===null&&d.readyState==='READY');
}
function checkProject(p){
 check(p?.id===PROJECT&&p.accountId===TEAM&&p.name==='hoopcheck-app-review-isolated'&&hasAllDeploymentProtection(p.ssoProtection)&&p.link==null);
}
// Only independent GETs of the exact immutable deployment, project and
// uploaded manifest are needed. A mutable alias is never contacted or trusted.
export async function verifyImmutableRuntime(get,probe,pre,target){
 const sha=precheck(pre);targetcheck(target,sha);
 check(typeof get==='function'&&typeof probe==='function');
 const route=paths(pre,target);
 const [d,p,m]=await Promise.all([get(route.deployment),get(route.project),get(route.manifest)]);
 checkDeployment(d,target);checkProject(p);
 check(typeof m?.data==='string'&&m.data.length<=524288&&/^[A-Za-z0-9+/]+={0,2}$/.test(m.data));
 const bytes=Buffer.from(m.data,'base64');
 check(bytes.toString('base64')===m.data&&digest('sha1',bytes)===pre.sourceManifestSha1&&digest('sha256',bytes)===pre.sourceManifestSha256);
 const manifest=JSON.parse(bytes.toString('utf8'));
 check(manifest.kind==='review-api-only-source'&&manifest.originMode===MODE&&manifest.sourceRevision===pre.sourceRevision&&manifest.deploymentAuthorized===false);
 check(await probe(pre,target,sha)===true);
 // Confirm the same generated deployment remains READY and protected after
 // the challenge; any removal or target drift holds before a lease is issued.
 const [last,project]=await Promise.all([get(route.deployment),get(route.project)]);
 checkDeployment(last,target);checkProject(project);
 return Object.freeze({preapprovalSha256:sha,runtimePreapprovalSha256:sha,deploymentId:target.deploymentId,deploymentHost:target.deploymentHost,origin:target.origin});
}
// Candidate v2 Stage 2 collector, deliberately without a callable workflow.
// Requires a future exact independently approved preapproval and target packet.
export async function collectImmutableStage2({get,probe,preapproval,targetPacket,credentialSha256}){
 const pre=packet(preapproval,preFields),target=packet(targetPacket,targetFields);
 check(valid(credentialSha256,64));
 const checked=await verifyImmutableRuntime(get,probe,pre,target);
 return Object.freeze({version:2,...checked,sourceRevision:pre.sourceRevision,sourceManifestSha1:pre.sourceManifestSha1,sourceManifestSha256:pre.sourceManifestSha256,
  publishableKeySha256:pre.publishableKeySha256,serviceKeySha256:pre.serviceKeySha256,projectId:PROJECT,teamId:TEAM,githubEnvironmentId:ENV_ID,
  readOnlyCredentialSha256:credentialSha256,runtimeBodylessHeadVerified:true,immutableDeploymentVerifiedBeforeAndAfter:true,
  previewProtectionAllVerified:true,gitUnlinkedVerified:true});
}
export async function readProtectedOriginPin(get,environmentPath,environmentId,getVercel,probe,credentialSha256){
 check(typeof get==='function'&&environmentId===ENV_ID&&environmentPath===ENV_PATH);
 const names=['HC_APP_REVIEW_API_ORIGIN','HC_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256','HC_APP_REVIEW_ORIGIN_PREAPPROVAL','HC_APP_REVIEW_FINAL_DEPLOYMENT_ATTESTATION'];
 const values=await Promise.all(names.map(name=>get(environmentPath+'/variables/'+name)));
 check(values.every((r,i)=>r?.name===names[i]&&typeof r.value==='string'));
 const origin=values[0].value,approvalSha256=values[1].value;
 const pre=packet(values[2].value,preFields),final=packet(values[3].value,finalFields);
 const sha=precheck(pre);targetcheck(final,sha);
 check(final.origin===origin&&final.runtimePreapprovalSha256===sha&&
  final.sourceManifestSha256===pre.sourceManifestSha256&&final.publishableKeySha256===pre.publishableKeySha256&&final.serviceKeySha256===pre.serviceKeySha256&&
  valid(final.configurationEvidenceSha256,64)&&final.configurationReviewed===true&&final.immutableHostReviewed===true&&final.readOnlyCredentialReviewed===true&&valid(credentialSha256,64)&&final.readOnlyCredentialSha256===credentialSha256&&
  approvalDigest(final)===approvalSha256);
 await verifyImmutableRuntime(getVercel,probe,pre,final);
 return Object.freeze({environmentId,origin,approvalSha256,preapprovalSha256:sha,deploymentId:final.deploymentId,deploymentHost:final.deploymentHost});
}
export function requireExactApprovedOrigin(record,pin){
 check(record?.originReviewed===true&&pin?.environmentId===ENV_ID&&valid(pin.preapprovalSha256,64)&&valid(pin.approvalSha256,64)&&record.originApprovalSha256===pin.approvalSha256);
 targetcheck({version:2,preapprovalSha256:pin.preapprovalSha256,deploymentId:pin.deploymentId,deploymentHost:pin.deploymentHost,origin:pin.origin},pin.preapprovalSha256);
 check(record.apiOrigin===pin.origin);
 return pin.origin;
}
