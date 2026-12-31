import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {approvalDigest} from './origin-pin.mjs';
import {readProtectedOriginPin,requireExactApprovedOrigin,collectImmutableStage2,protectedRuntimeProbe} from './immutable-origin-pin.mjs';
const env='/environments/hoopcheck-app-review-isolated',id='32702899597';
const team='team_0qCKtROqKm5CDZQcPw2IKPUt',project='prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz';
const deploymentId='dpl_UnitImmutableFixture123456',deploymentHost='hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app';
const origin='https://'+deploymentHost,sourceRevision='a'.repeat(40);
const bytes=Buffer.from(JSON.stringify({kind:'review-api-only-source',originMode:'vercel-generated-deployment-v1',sourceRevision,deploymentAuthorized:false}));
const hash=alg=>createHash(alg).update(bytes).digest('hex');
const pre={version:2,originMode:'vercel-generated-deployment-v1',testProject:'oibsppyngtbfaitlxlvl',githubEnvironmentId:id,vercelTeamId:team,vercelProjectId:project,sourceRevision,sourceManifestSha256:hash('sha256'),sourceManifestSha1:hash('sha1'),publishableKeySha256:'1'.repeat(64),serviceKeySha256:'2'.repeat(64)};
const target={version:2,preapprovalSha256:approvalDigest(pre),deploymentId,deploymentHost,origin};
const credentialSha256='5'.repeat(64);
const final={...target,readOnlyCredentialSha256:credentialSha256,runtimePreapprovalSha256:approvalDigest(pre),sourceManifestSha256:pre.sourceManifestSha256,publishableKeySha256:pre.publishableKeySha256,serviceKeySha256:pre.serviceKeySha256,configurationEvidenceSha256:'3'.repeat(64),configurationReviewed:true,immutableHostReviewed:true,readOnlyCredentialReviewed:true};
const canonical=v=>JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))));
const d={id:deploymentId,url:deploymentHost,projectId:project,target:null,readyState:'READY'};
const p={id:project,accountId:team,name:'hoopcheck-app-review-isolated',ssoProtection:{deploymentType:'all'},link:null};
const f={data:bytes.toString('base64')};
const paths={d:'/v13/deployments/'+deploymentId+'?teamId='+team,p:'/v9/projects/'+project+'?teamId='+team,f:'/v8/deployments/'+deploymentId+'/files/'+pre.sourceManifestSha1+'?teamId='+team};
const github=(a=pre,b=final,vars={})=>async path=>{const name=path.split('/').at(-1);assert.equal(path,env+'/variables/'+name);return {name,value:{HC_APP_REVIEW_API_ORIGIN:b.origin,HC_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256:approvalDigest(b),HC_APP_REVIEW_ORIGIN_PREAPPROVAL:canonical(a),HC_APP_REVIEW_FINAL_DEPLOYMENT_ATTESTATION:canonical(b),...vars}[name]};};
const live=({dep=d,proj=p,file=f,lastDep=dep,lastProj=proj}={})=>{let n=0,m=0;return async path=>{assert.ok(!path.includes('aliases'));if(path===paths.d)return n++===0?dep:lastDep;if(path===paths.p)return m++===0?proj:lastProj;if(path===paths.f)return file;throw Error('unexpected GET');};};
const bypass='synthetic-immutable-automation-bypass';
const runtimeFetch=(over={})=>async (url,options)=>{
 assert.equal(url,origin+'/api/mobile/review/home-feed');assert.equal(options.method,'HEAD');assert.equal(options.redirect,'error');assert.equal(options.body,undefined);assert.equal(options.headers.authorization,undefined);assert.equal(options.headers.apikey,undefined);
 assert.equal(options.headers['x-vercel-protection-bypass'],bypass);assert.equal(options.headers['x-hoopcheck-review-runtime-deployment-id'],deploymentId);
 assert.equal(options.headers['x-hoopcheck-review-runtime-preapproval-sha256'],approvalDigest(pre));assert.equal(options.headers['x-hoopcheck-review-runtime-publishable-sha256'],pre.publishableKeySha256);assert.equal(options.headers['x-hoopcheck-review-runtime-service-sha256'],pre.serviceKeySha256);
 return {url,status:204,body:null,redirected:false,headers:new Headers({'cache-control':'private, no-store','x-hoopcheck-review-runtime-challenge':options.headers['x-hoopcheck-review-runtime-challenge']}),...over};
};
const probe=protectedRuntimeProbe(runtimeFetch(),bypass);
const read=(g=github(),v=live(),pr=probe)=>readProtectedOriginPin(g,env,id,v,pr,credentialSha256);
test('v2 binds independently reviewed generated URL and new immutable id to live manifest and exact ledger',async()=>{
 const pin=await read();assert.equal(pin.origin,origin);assert.equal(pin.deploymentId,deploymentId);assert.equal(pin.approvalSha256,approvalDigest(final));
 const row={originReviewed:true,apiOrigin:origin,originApprovalSha256:approvalDigest(final)};
 assert.equal(requireExactApprovedOrigin(row,pin),origin);
 for(const o of [origin+'/', 'https://hoopcheck-app-review-isolated-preview-hoopcheck.vercel.app','https://other.vercel.app','https://hoopcheck.online'])
  assert.throws(()=>requireExactApprovedOrigin({...row,apiOrigin:o},pin));
 assert.throws(()=>requireExactApprovedOrigin({...row,originApprovalSha256:approvalDigest(pre)},pin));
 assert.throws(()=>requireExactApprovedOrigin(row,{...pin,deploymentHost:'hoopcheck-app-review-isolated-wrong-hoopcheck.vercel.app'}));
});
test('legacy receipts, old deployments, alias, incomplete independent clearance and malformed packets deny before any request',async()=>{
 const never=async()=>assert.fail('remote call before valid receipt');
 for(const o of [{version:1},{origin:'https://hoopcheck-app-review-isolated-preview-hoopcheck.vercel.app',deploymentHost:'hoopcheck-app-review-isolated-preview-hoopcheck.vercel.app'},{deploymentId:'dpl_GpQv7GPwv4mDfTcGrzGFqikq6Fvt'},{deploymentId:'dpl_HJixjcK6wj4V7JY32i9LtGfCBBA8'},{configurationReviewed:false},{immutableHostReviewed:false},{readOnlyCredentialReviewed:false},{readOnlyCredentialSha256:'6'.repeat(64)},{runtimePreapprovalSha256:'4'.repeat(64)},{serviceKeySha256:'4'.repeat(64)}])
  await assert.rejects(read(github(pre,{...final,...o}),never));
 await assert.rejects(read(github({...pre,originMode:'alias'},final),never));
 await assert.rejects(read(github(pre,final,{HC_APP_REVIEW_FINAL_DEPLOYMENT_ATTESTATION:JSON.stringify(final,null,2)}),never));
});
test('deployment drift, runtime challenge failure, disabled protection and manifest mismatch deny',async()=>{
 for(const opts of [{dep:{...d,url:'hoopcheck-app-review-isolated-wrong-hoopcheck.vercel.app'}},{lastDep:{...d,readyState:'ERROR'}},{lastProj:{...p,ssoProtection:null}},{proj:{...p,link:{}}},{file:{data:Buffer.from('not the manifest').toString('base64')}}])
  await assert.rejects(read(github(),live(opts)));
 for(const changed of [{redirected:true},{status:403},{url:'https://wrong.vercel.app'}])
  await assert.rejects(read(github(),live(),protectedRuntimeProbe(runtimeFetch(changed),bypass)));
});
test('v2 Stage 2 candidate has no final approval or lease and cannot reuse old artifact',async()=>{
 const e=await collectImmutableStage2({get:live(),probe,preapproval:canonical(pre),targetPacket:canonical(target),credentialSha256});
 assert.equal(e.origin,origin);assert.equal(e.preapprovalSha256,approvalDigest(pre));assert.equal(e.configurationReviewed,undefined);
 await assert.rejects(collectImmutableStage2({get:async()=>assert.fail('old artifact queried'),probe,preapproval:canonical(pre),targetPacket:canonical({...target,deploymentId:'dpl_GpQv7GPwv4mDfTcGrzGFqikq6Fvt'}),credentialSha256}));
});
