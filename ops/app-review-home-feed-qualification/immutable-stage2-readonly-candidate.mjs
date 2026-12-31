// Source candidate: no installed workflow, dispatch, DB access, qualification,
// lease, deployment mutation or independent final clearance. The protected
// environment must be explicitly reviewed/approved before any live invocation.
import {createHash} from 'node:crypto';
import {approvalDigest} from './origin-pin.mjs';
import {collectImmutableStage2,protectedRuntimeProbe} from './immutable-origin-pin.mjs';
const check=v=>{if(!v)throw Error('held');};
const hash=s=>createHash('sha256').update(s).digest('hex');
const team='team_0qCKtROqKm5CDZQcPw2IKPUt',project='prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz';
async function main(){
 const e=process.env;
 check(e.GITHUB_ACTIONS==='true'&&e.GITHUB_REPOSITORY==='jacoriejay-afk/Hoopcheck'&&e.GITHUB_REPOSITORY_ID==='1398296057'&&e.GITHUB_EVENT_NAME==='workflow_dispatch'&&
  e.GITHUB_REF==='refs/heads/main'&&e.GITHUB_ACTOR_ID==='336123767'&&e.GITHUB_RUN_ATTEMPT==='1'&&e.HC_APP_REVIEW_ENVIRONMENT_ID==='32702899597'&&e.HC_APP_REVIEW_QUALIFICATION_ENABLED==='false'&&
  /^[0-9]+$/.test(e.GITHUB_RUN_ID??'')&&/^[a-f0-9]{40}$/.test(e.GITHUB_SHA??''));
 const token=e.HC_APP_REVIEW_VERCEL_READ_TOKEN,bypass=e.HC_APP_REVIEW_VERCEL_PROTECTION_BYPASS;
 check(typeof token==='string'&&/^[A-Za-z0-9_-]{24,512}$/.test(token)&&typeof bypass==='string'&&/^[A-Za-z0-9_-]{24,512}$/.test(bypass)&&token!==bypass);
 const credentialSha256=hash(token);
 check(credentialSha256===e.HC_APP_REVIEW_VERCEL_VIEWER_SHA256);
 const preapproval=e.HC_APP_REVIEW_ORIGIN_PREAPPROVAL,targetPacket=e.HC_APP_REVIEW_IMMUTABLE_STAGE2_TARGET;
 check(typeof preapproval==='string'&&preapproval.length<=8192&&typeof targetPacket==='string'&&targetPacket.length<=8192);
 const pre=JSON.parse(preapproval),target=JSON.parse(targetPacket);
 check(pre.vercelTeamId===team&&pre.vercelProjectId===project&&/^[a-f0-9]{40}$/.test(pre.sourceManifestSha1)&&/^dpl_[A-Za-z0-9]{12,64}$/.test(target.deploymentId));
 const routes=new Set(['/v13/deployments/'+target.deploymentId+'?teamId='+team,'/v9/projects/'+project+'?teamId='+team,'/v8/deployments/'+target.deploymentId+'/files/'+pre.sourceManifestSha1+'?teamId='+team]);
 const get=async path=>{
  check(routes.has(path));const url='https://api.vercel.com'+path;
  const r=await fetch(url,{method:'GET',redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10000),headers:{authorization:'Bearer '+token,accept:'application/json'}});
  check(r.status===200&&!r.redirected&&r.url===url&&r.body);
  let n=0;const chunks=[],reader=r.body.getReader();
  try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;check(n<=1048576);chunks.push(Buffer.from(value));}}
  finally{await reader.cancel().catch(()=>{});}
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
 };
 const evidence=await collectImmutableStage2({get,probe:protectedRuntimeProbe(fetch,bypass),preapproval,targetPacket,credentialSha256});
 const packet={...evidence,qualificationEnabled:false,runId:e.GITHUB_RUN_ID,runAttempt:e.GITHUB_RUN_ATTEMPT,runnerSourceRevision:e.GITHUB_SHA};
 console.log('APP_REVIEW_IMMUTABLE_STAGE2_EVIDENCE '+JSON.stringify(packet));
 console.log('APP_REVIEW_IMMUTABLE_STAGE2_EVIDENCE_SHA256 '+approvalDigest(packet));
}
main().catch(()=>{console.log('APP_REVIEW_IMMUTABLE_STAGE2_HELD');process.exitCode=1;});
