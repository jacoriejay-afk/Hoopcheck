import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readProtectedOriginPin,requireExactApprovedOrigin,approvalDigest,protectedRuntimeProbe} from './origin-pin.mjs';
const env='/environments/hoopcheck-app-review-isolated',id='32702899597';
const team='team_0qCKtROqKm5CDZQcPw2IKPUt',project='prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz';
const hostname='hoopcheck-app-review-isolated-preview-hoopcheck.vercel.app',origin='https://'+hostname;
const deploymentId='dpl_UnitFinalFixture1234567890',deploymentHost='hoopcheck-app-review-isolated-unitfinal-hoopcheck.vercel.app';
const sourceRevision='a'.repeat(40),manifest=Buffer.from(JSON.stringify({kind:'review-api-only-source',sourceRevision,deploymentAuthorized:false}));
const hash=algorithm=>createHash(algorithm).update(manifest).digest('hex');
const pre={version:1,origin,testProject:'oibsppyngtbfaitlxlvl',githubEnvironmentId:id,vercelTeamId:team,vercelProjectId:project,sourceRevision,sourceManifestSha256:hash('sha256'),sourceManifestSha1:hash('sha1'),publishableKeySha256:'1'.repeat(64),serviceKeySha256:'2'.repeat(64)};
const final={version:1,origin,preapprovalSha256:approvalDigest(pre),runtimePreapprovalSha256:approvalDigest(pre),deploymentId,deploymentHost,sourceManifestSha256:pre.sourceManifestSha256,publishableKeySha256:pre.publishableKeySha256,serviceKeySha256:pre.serviceKeySha256,configurationEvidenceSha256:'3'.repeat(64),configurationReviewed:true,exclusiveAliasWriterReviewed:true};
const serialize=v=>JSON.stringify(Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b))));
const github=(p=pre,f=final,overrides={})=>async path=>{
 const name=path.split('/').at(-1);assert.equal(path,env+'/variables/'+name);
 const value={HC_APP_REVIEW_API_ORIGIN:origin,HC_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256:approvalDigest(f),HC_APP_REVIEW_ORIGIN_PREAPPROVAL:serialize(p),HC_APP_REVIEW_FINAL_DEPLOYMENT_ATTESTATION:serialize(f),...overrides}[name];
 return {name,value};
};
const alias={alias:hostname,projectId:project,deploymentId,deployment:{id:deploymentId,url:deploymentHost},redirect:null,deletedAt:null};
const dep={id:deploymentId,url:deploymentHost,project:{id:project},target:null,readyState:'READY'};
const proj={id:project,accountId:team,name:'hoopcheck-app-review-isolated',ssoProtection:{deploymentType:'all'}};
const file={data:manifest.toString('base64')};
const paths={
 alias:'/v4/aliases/'+hostname+'?projectId='+project+'&teamId='+team,
 deployment:'/v13/deployments/'+deploymentId+'?teamId='+team,
 project:'/v9/projects/'+project+'?teamId='+team,
 file:'/v8/deployments/'+deploymentId+'/files/'+pre.sourceManifestSha1+'?teamId='+team,
};
const live=({a=alias,d=dep,p=proj,f=file,last=a}={})=>{
 let aliases=0;
 return async path=>{
  switch(path){
   case paths.alias:return aliases++===0?a:last;
   case paths.deployment:return d;
   case paths.project:return p;
   case paths.file:return f;
   default:throw Error('Unexpected Vercel request');
  }
 };
};
const row={originReviewed:true,apiOrigin:origin,originApprovalSha256:approvalDigest(final)};
const bypass='synthetic-project-protection-bypass';
const runtimeUrl='https://'+deploymentHost+'/api/mobile/review/home-feed';
const runtimeFetch=over=>async (url,options)=>{
 assert.equal(url,runtimeUrl);assert.equal(options.method,'HEAD');assert.equal(options.redirect,'error');assert.equal(options.cache,'no-store');
 assert.equal(options.body,undefined);assert.equal(options.headers.authorization,undefined);assert.equal(options.headers.apikey,undefined);
 assert.equal(options.headers['x-vercel-protection-bypass'],bypass);
 assert.equal(options.headers['x-hoopcheck-review-runtime-deployment-id'],deploymentId);
 assert.equal(options.headers['x-hoopcheck-review-runtime-preapproval-sha256'],approvalDigest(pre));
 assert.equal(options.headers['x-hoopcheck-review-runtime-publishable-sha256'],pre.publishableKeySha256);
 assert.equal(options.headers['x-hoopcheck-review-runtime-service-sha256'],pre.serviceKeySha256);
 const challenge=options.headers['x-hoopcheck-review-runtime-challenge'];assert.match(challenge,/^[a-f0-9]{64}$/);
 return {url,status:204,redirected:false,body:null,headers:new Headers({'x-hoopcheck-review-runtime-challenge':challenge,'cache-control':'private, no-store'}),...over};
};
const probe=protectedRuntimeProbe(runtimeFetch(),bypass);
const read=(g=github(),v=live(),p=probe)=>readProtectedOriginPin(g,env,id,v,p);
test('two-stage digest, finalized immutable deployment, exact manifest and live protected alias bind the ledger',async()=>{
 const pin=await read();
 assert.equal(pin.deploymentId,deploymentId);
 assert.equal(pin.preapprovalSha256,approvalDigest(pre));
 assert.equal(requireExactApprovedOrigin(row,pin),origin);
 for(const r of [{...row,apiOrigin:'https://unapproved-origin.vercel.app'},{...row,originApprovalSha256:approvalDigest(pre)},{...row,originReviewed:false},{...row,apiOrigin:'https://hoopcheck.online'}])assert.throws(()=>requireExactApprovedOrigin(r,pin));
 assert.throws(()=>requireExactApprovedOrigin(row,undefined));
 assert.throws(()=>requireExactApprovedOrigin(row,{...pin,environmentId:'1'}));
 assert.throws(()=>requireExactApprovedOrigin(row,{...pin,origin:origin+'/'}));
 await assert.rejects(readProtectedOriginPin(github(),'/actions/variables',id,live()));
 await assert.rejects(readProtectedOriginPin(github(),env,'1',live()));
 await assert.rejects(readProtectedOriginPin(github(),env,id));
 await assert.rejects(readProtectedOriginPin(github(),env,id,live()));
});
test('raw Vercel all-deployments protection and normalized true both pass; null or explicit disabled fail',async()=>{
 for(const protection of [{deploymentType:'all'},{enabled:true,deploymentType:'all'}])
  assert.equal((await read(github(),live({p:{...proj,ssoProtection:protection}}))).deploymentId,deploymentId);
 for(const protection of [undefined,null,{},[],{deploymentType:'preview'},{deploymentType:'all_except_custom_domains'},
  {enabled:false,deploymentType:'all'},{enabled:null,deploymentType:'all'},{enabled:'true',deploymentType:'all'}])
  await assert.rejects(read(github(),live({p:{...proj,ssoProtection:protection}})));
});
test('missing, forged, mismatched or dark-only receipt holds before Vercel calls',async()=>{
 const never=async()=>assert.fail('Vercel called without valid protected approvals');
 for(const f of [{...final,preapprovalSha256:'4'.repeat(64)},{...final,runtimePreapprovalSha256:'4'.repeat(64)},{...final,deploymentId:'dpl_HJixjcK6wj4V7JY32i9LtGfCBBA8'},{...final,configurationReviewed:false},{...final,exclusiveAliasWriterReviewed:false},{...final,origin:'https://hoopcheck.online'},{...final,serviceKeySha256:'4'.repeat(64)},{...final,sourceManifestSha256:'4'.repeat(64)}])await assert.rejects(read(github(pre,f),never),/origin held/);
 await assert.rejects(read(github({...pre,testProject:'ucbdceaieyenljcwlhnj'},final),never));
 await assert.rejects(read(github(pre,final,{HC_APP_REVIEW_API_ORIGIN_APPROVAL_SHA256:approvalDigest(pre)}),never));
 await assert.rejects(read(github(pre,final,{HC_APP_REVIEW_FINAL_DEPLOYMENT_ATTESTATION:''}),never));
 await assert.rejects(read(github(pre,final,{HC_APP_REVIEW_ORIGIN_PREAPPROVAL:JSON.stringify(pre)}),never));
});
test('alias moves, redirect, prod target, wrong manifest, disabled protection, linked Git and missing deployment all hold',async()=>{
 for(const scenario of [
  {a:{...alias,deploymentId:'dpl_OtherFixture1234567890'}},
  {last:{...alias,deploymentId:'dpl_OtherFixture1234567890'}},
  {a:{...alias,redirect:'https://hoopcheck.online'}},
  {a:{...alias,deletedAt:1}},
  {d:{...dep,target:'production'}},
  {d:{...dep,readyState:'BUILDING'}},
  {d:{...dep,project:{id:'prj_other'}}},
  {p:{...proj,ssoProtection:{enabled:true,deploymentType:'all_except_custom_domains'}}},
  {p:{...proj,link:{repo:'other'}}},
  {f:{data:Buffer.from('different').toString('base64')}},
  {f:{data:manifest.toString('base64')+'...[truncated]'}},
 ])await assert.rejects(read(github(),live(scenario)));
 await assert.rejects(read(github(),async()=>{throw Error('provider unavailable')}));
});


test('the protected runtime must answer the fresh challenge before the final alias recheck; no cookie, JWT, service key, redirect or cache fallback',async()=>{
 let probed=false,aliasReads=0;const get=live();
 const v=async path=>{if(path===paths.alias&&++aliasReads===2)assert.equal(probed,true);return get(path);};
 assert.equal((await read(github(),v,async(...a)=>{const ok=await probe(...a);probed=true;return ok;})).deploymentId,deploymentId);
 await assert.rejects(read(github(),live(),async()=>false));
 for(const bad of [
  {status:403},{status:200},{redirected:true},{url:'https://wrong.vercel.app/api/mobile/review/home-feed'},
  {body:'unexpected'},{headers:new Headers({'x-hoopcheck-review-runtime-challenge':'stale','cache-control':'private, no-store'})},
  {headers:new Headers({'cache-control':'public,max-age=600'})},
 ])await assert.rejects(read(github(),live(),protectedRuntimeProbe(runtimeFetch(bad),bypass)));
 await assert.rejects(read(github(),live(),protectedRuntimeProbe(runtimeFetch(),'')));
 await assert.rejects(protectedRuntimeProbe(async()=>assert.fail('sent bypass to arbitrary host'),bypass)(pre,{...final,deploymentHost:'evil.example'},approvalDigest(pre)));
});
