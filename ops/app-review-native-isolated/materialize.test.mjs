import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {runInNewContext} from 'node:vm';
import {planOverlay,verifyAttestation} from './materialize.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const paths=['apps/mobile/package.json','apps/mobile/app.json','apps/mobile/eas.json',
 'apps/mobile/src/lib/runtimeEnvironment.ts','apps/mobile/src/lib/runtimeEnvironmentCore.ts'];
const files=Object.fromEntries(paths.map(p=>[p,readFileSync(resolve(root,p),'utf8')]));
const revision='95d889d4399e6a89a73e6ab18361fb53016052cd';
test('approved attestation and exact source preimages are required',()=>{
 assert.doesNotThrow(()=>verifyAttestation());
 assert.throws(()=>verifyAttestation(undefined,'sb_publishable_wrong'));
 assert.throws(()=>verifyAttestation({version:2}));
 assert.throws(()=>planOverlay({...files,[paths[0]]:files[paths[0]]+' '},revision));
 assert.throws(()=>planOverlay(files,'main'));
});
test('only the isolated overlay gets the pinned entry, app identity and disabled updates',()=>{
 const out=planOverlay(files,revision);
 const pkg=JSON.parse(out[paths[0]]),app=JSON.parse(out['apps/mobile/app.json']).expo;
 const eas=JSON.parse(out['apps/mobile/eas.json']);
 assert.equal(pkg.main,'./review-isolated-entry.js');
 assert.equal(app.ios.bundleIdentifier,'online.hoopcheck.app.reviewisolated');
 assert.equal(app.android.package,'online.hoopcheck.app.reviewisolated');
 assert.equal(app.updates.enabled,false);
 assert.equal(app.ios.associatedDomains,undefined);
 assert.equal(app.android.intentFilters,undefined);
 assert.equal(eas.build['app-review-isolated'].distribution,'internal');
 assert.equal(eas.build.production.buildType,JSON.parse(files['apps/mobile/eas.json']).build.production.buildType);
 assert.match(out['apps/mobile/src/lib/runtimeEnvironmentCore.ts'],/finalAttestationSha256/);
 assert.doesNotMatch(out['apps/mobile/src/lib/runtimeEnvironmentCore.ts'],/REVIEWED_NATIVE_ORIGIN_PIN_NOT_AUTHORIZED/);
 assert.match(out['apps/mobile/src/lib/runtimeEnvironment.ts'],/runtime\.selectReviewBeforeImport\(\)/);
 assert.match(files['apps/mobile/src/lib/runtimeEnvironmentCore.ts'],/REVIEWED_NATIVE_ORIGIN_PIN_NOT_AUTHORIZED/);
 assert.equal(JSON.parse(files[paths[0]]).main,'expo-router/entry');
});
test('entry refuses ordinary context before loading the router',()=>{
 const entry=planOverlay(files,revision)['apps/mobile/review-isolated-entry.js'];
 for(const mode of ['ordinary','apple-review']){
  const calls=[];const require=name=>{calls.push(name);if(name==='./src/lib/runtimeEnvironment')return {nativeEnvironment:()=>({mode})};if(name==='expo-router/entry')return {};throw Error(name);};
  if(mode==='ordinary')assert.throws(()=>runInNewContext(entry,{require}));
  else assert.doesNotThrow(()=>runInNewContext(entry,{require}));
  assert.deepEqual(calls,mode==='ordinary'?['./src/lib/runtimeEnvironment']:['./src/lib/runtimeEnvironment','expo-router/entry']);
 }
});

test('the real isolated latch accepts only the pinned context before router import',async()=>{
 const dir=mkdtempSync(resolve(tmpdir(),'hc-native-review-'));
 try{
  const out=planOverlay(files,revision);
  const corePath='apps/mobile/src/lib/runtimeEnvironmentCore.ts',authPath='lib/auth/apple-review-context.ts';
  for(const [p,s] of [[corePath,out[corePath]],[authPath,readFileSync(resolve(root,authPath),'utf8')]]){
   const full=resolve(dir,p);mkdirSync(dirname(full),{recursive:true});writeFileSync(full,s);
  }
  const {createNativeRuntimeLatch}=await import(pathToFileURL(resolve(dir,corePath)).href);
  const line=out['apps/mobile/src/lib/runtimeEnvironment.ts'].split('\n').find(l=>l.startsWith('const runtime ='));
  const config=JSON.parse(line.slice('const runtime = createNativeRuntimeLatch({}, '.length,-2));
  const latch=createNativeRuntimeLatch({},config);
  const selected=latch.selectReviewBeforeImport();
  assert.equal(selected.mode,'apple-review');assert.equal(selected.supabaseUrl,'https://oibsppyngtbfaitlxlvl.supabase.co');
  assert.equal(selected.apiOrigin,config.api);
  for(const bad of [
   {...config,api:'https://hoopcheck-app-review-isolated-attacker-hoopcheck.vercel.app',approvedApi:'https://hoopcheck-app-review-isolated-attacker-hoopcheck.vercel.app'},
   {...config,publishableKey:'sb_publishable_wrong',approvedPublishableKey:'sb_publishable_wrong'},
   {...config,database:'https://ucbdceaieyenljcwlhnj.supabase.co'}]){
   const denied=createNativeRuntimeLatch({},bad);assert.throws(()=>denied.selectReviewBeforeImport());assert.throws(()=>denied.read());
  }
 }finally{rmSync(dir,{recursive:true,force:true});}
});
