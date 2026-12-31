// One exact Stage 2 evidence collection. No qualification, Test credential,
// DB client, account lease, deployment change, or self-approval is available.
import {createHash} from 'node:crypto';
import {approvalDigest,protectedRuntimeProbe} from './origin-pin.mjs';

const pre=Object.freeze({"githubEnvironmentId":"32702899597","origin":"https://hoopcheck-app-review-isolated-preview-hoopcheck.vercel.app","publishableKeySha256":"6bddc368ee10eab0e1effc80aeafd4762b1385a9684276a68ef3d90c5da9de2b","serviceKeySha256":"873d80223dfc71a5849efbf8d8c0ff8653cc63db52e6d52af55cc9c3c9c3632c","sourceManifestSha1":"6bb89b5b029575f5b7eaa692b20b1b46d58da623","sourceManifestSha256":"9f709e8092dafdf3c43078dac3c41b2d637c8753b9c25586b3fd87126c7f9eae","sourceRevision":"43bca5da74412a965f427ab6f8ae8b757ad0d3db","testProject":"oibsppyngtbfaitlxlvl","vercelProjectId":"prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz","vercelTeamId":"team_0qCKtROqKm5CDZQcPw2IKPUt","version":1});
const expected='deb692c77e4d5227730ed5818698c11cecd70207d1159829d82e6407134adaf8';
const target=Object.freeze({
 preapprovalSha256:expected,
 deploymentId:'dpl_GpQv7GPwv4mDfTcGrzGFqikq6Fvt',
 deploymentHost:'hoopcheck-app-review-isolated-pgov1iu5v-hoopcheck.vercel.app',
});
const alias=new URL(pre.origin).hostname;
const scope='teamId='+pre.vercelTeamId;
const routes=Object.freeze({
 alias:'/v4/aliases/'+alias+'?projectId='+pre.vercelProjectId+'&'+scope,
 deployment:'/v13/deployments/'+target.deploymentId+'?'+scope,
 project:'/v9/projects/'+pre.vercelProjectId+'?'+scope,
 manifest:'/v8/deployments/'+target.deploymentId+'/files/'+pre.sourceManifestSha1+'?'+scope,
});
const digest=(alg,bytes)=>createHash(alg).update(bytes).digest('hex');
let stage='scope';
const requireExact=(condition)=>{if(!condition)throw Error('held');};
const assertAlias=(a)=>requireExact(a?.alias===alias&&a.projectId===pre.vercelProjectId&&
 a.deploymentId===target.deploymentId&&a.redirect===null&&a.deletedAt===null&&
 (a.deployment===undefined||a.deployment?.id===target.deploymentId&&a.deployment?.url===target.deploymentHost));

async function main(){
 const env=process.env;
 requireExact(approvalDigest(pre)===expected&&env.HC_APP_REVIEW_ENVIRONMENT_ID===pre.githubEnvironmentId&&
  env.HC_APP_REVIEW_QUALIFICATION_ENABLED==='false'&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&
  env.GITHUB_REF==='refs/heads/main'&&env.GITHUB_ACTOR_ID==='336123767'&&env.GITHUB_RUN_ATTEMPT==='1'&&
  /^[0-9]+$/.test(env.GITHUB_RUN_ID??'')&&/^[a-f0-9]{40}$/.test(env.GITHUB_SHA??''));
 const token=env.HC_APP_REVIEW_VERCEL_READ_TOKEN,bypass=env.HC_APP_REVIEW_VERCEL_PROTECTION_BYPASS;
 requireExact(typeof token==='string'&&/^[A-Za-z0-9_-]{24,512}$/.test(token)&&typeof bypass==='string'&&
  /^[A-Za-z0-9_-]{24,512}$/.test(bypass)&&token!==bypass);
 // Only these four exact GET URLs; the bypass never leaves the immutable host
 // and the management token never leaves api.vercel.com. No redirect/retry.
 const get=async path=>{
  requireExact(Object.values(routes).includes(path));
  const url='https://api.vercel.com'+path;
  const res=await fetch(url,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),
   headers:{authorization:'Bearer '+token,accept:'application/json'}});
  requireExact(res.status===200&&!res.redirected&&res.url===url);
  const body=await res.text(); requireExact(body.length<=1048576);
  return JSON.parse(body);
 };
 stage='immutable-deployment-and-alias';
 const [a,d,p,m]=await Promise.all([get(routes.alias),get(routes.deployment),get(routes.project),get(routes.manifest)]);
 assertAlias(a);
 requireExact(d?.id===target.deploymentId&&d.url===target.deploymentHost&&
  (d.projectId??d.project?.id)===pre.vercelProjectId&&
  (d.projectId===undefined||d.projectId===pre.vercelProjectId)&&
  (d.project===undefined||d.project?.id===pre.vercelProjectId)&&d.target===null&&d.readyState==='READY');
 requireExact(p?.id===pre.vercelProjectId&&p.accountId===pre.vercelTeamId&&p.name==='hoopcheck-app-review-isolated'&&
  p.ssoProtection?.enabled===true&&p.ssoProtection?.deploymentType==='all'&&p.link==null);
 stage='uploaded-manifest';
 requireExact(typeof m?.data==='string'&&m.data.length<=524288&&/^[A-Za-z0-9+/]+={0,2}$/.test(m.data));
 const bytes=Buffer.from(m.data,'base64');
 requireExact(bytes.toString('base64')===m.data&&digest('sha1',bytes)===pre.sourceManifestSha1&&
  digest('sha256',bytes)===pre.sourceManifestSha256);
 const manifest=JSON.parse(bytes.toString('utf8'));
 requireExact(manifest.kind==='review-api-only-source'&&manifest.sourceRevision===pre.sourceRevision&&
  manifest.deploymentAuthorized===false&&manifest.routes?.length===8&&Object.keys(manifest.files??{}).length===590);
 stage='runtime-fingerprints';
 requireExact(await protectedRuntimeProbe(fetch,bypass)(pre,target,expected)===true);
 stage='final-alias-readback';
 assertAlias(await get(routes.alias));
 const evidence={
  version:1, origin:pre.origin, preapprovalSha256:expected,runtimePreapprovalSha256:expected,
  deploymentId:target.deploymentId,deploymentHost:target.deploymentHost,
  sourceRevision:pre.sourceRevision,sourceManifestSha1:pre.sourceManifestSha1,sourceManifestSha256:pre.sourceManifestSha256,
  publishableKeySha256:pre.publishableKeySha256,serviceKeySha256:pre.serviceKeySha256,
  projectId:pre.vercelProjectId,teamId:pre.vercelTeamId,githubEnvironmentId:pre.githubEnvironmentId,
  runtimeBodylessHeadVerified:true,previewProtectionAllVerified:true,gitUnlinkedVerified:true,
  aliasVerifiedBeforeAndAfter:true,qualificationEnabled:false,
  runId:env.GITHUB_RUN_ID,runAttempt:env.GITHUB_RUN_ATTEMPT,runnerSourceRevision:env.GITHUB_SHA,
 };
 console.log('APP_REVIEW_STAGE2_EVIDENCE '+JSON.stringify(evidence));
 console.log('APP_REVIEW_STAGE2_EVIDENCE_SHA256 '+approvalDigest(evidence));
 // Independent reviewer must still clear the configuration and exclusive alias
 // writer; these are not inferred or marked true by this evidence collector.
}
main().catch(()=>{console.error('APP_REVIEW_STAGE2_HELD '+stage);process.exitCode=1;});
