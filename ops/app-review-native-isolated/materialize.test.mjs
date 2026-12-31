import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync,mkdtempSync,rmSync,existsSync,symlinkSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {runInNewContext} from 'node:vm';
import {stripTypeScriptTypes} from 'node:module';
import {planOverlay as plan,verifyAttestation} from './materialize.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const paths=['apps/mobile/package.json','apps/mobile/app.json','apps/mobile/eas.json','apps/mobile/app.config.js',
 'apps/mobile/src/lib/runtimeEnvironment.ts','apps/mobile/src/lib/runtimeEnvironmentCore.ts'];
const files=Object.fromEntries(paths.map(p=>[p,readFileSync(resolve(root,p),'utf8')]));
const revision='95d889d4399e6a89a73e6ab18361fb53016052cd';
const signInSource=readFileSync(resolve(root,'ops/app-review-native-isolated/sign-in.template.txt'),'utf8');
const planOverlay=(files,revision)=>plan(files,revision,signInSource);
test('approved attestation and exact source preimages are required',()=>{
 assert.doesNotThrow(()=>verifyAttestation());
 assert.throws(()=>verifyAttestation(undefined,'sb_publishable_wrong'));
 assert.throws(()=>verifyAttestation({version:2}));
 assert.throws(()=>planOverlay({...files,[paths[0]]:files[paths[0]]+' '},revision));
 assert.throws(()=>planOverlay(files,'main'));
 assert.throws(()=>plan(files,revision,signInSource+'\n// altered'));
});
test('isolated overlay pins only the dedicated project and has no production build, submit or update configuration',()=>{
 const out=planOverlay(files,revision);
 const pkg=JSON.parse(out[paths[0]]),app=JSON.parse(out['apps/mobile/app.json']).expo;
 const eas=JSON.parse(out['apps/mobile/eas.json']);
 assert.equal(pkg.main,'./review-isolated-entry.js');
 assert.equal(app.ios.bundleIdentifier,'online.hoopcheck.app.reviewisolated');
 assert.equal(app.android.package,'online.hoopcheck.app.reviewisolated');
 assert.equal(app.updates.enabled,false);
 assert.equal(app.ios.associatedDomains,undefined);assert.equal(app.ios.entitlements,undefined);
 assert.equal(app.android.intentFilters,undefined);assert.deepEqual(app.extra,{eas:{projectId:'34dd928a-c4df-4d01-ba47-e7614814b4ad'}});assert.equal(app.owner,undefined);
 assert.deepEqual(Object.keys(eas.build),['app-review-isolated']);assert.equal(eas.submit,undefined);
 assert.equal(eas.cli.appVersionSource,'local');
 const config=out['apps/mobile/app.config.js'];
 for(const [env,appConfig] of [[{EAS_BUILD_PROFILE:'production'},app],[{EAS_BUILD:'true'},{...app,extra:undefined}],[{EAS_BUILD_PROFILE:'app-review-isolated'},{...app,extra:{eas:{projectId:'62f822cb-ab9a-42ba-8456-007d2822ef70'}}}]]){
  const moduleState={exports:{}};runInNewContext(config,{module:moduleState,process:{env}});
  assert.throws(()=>moduleState.exports({config:appConfig}));
 }
 const isolatedState={exports:{}};runInNewContext(config,{module:isolatedState,process:{env:{EAS_BUILD:'true',EAS_BUILD_PROFILE:'app-review-isolated'}}});
 assert.equal(isolatedState.exports({config:app}),app);
 const moduleState={exports:{}};runInNewContext(config,{module:moduleState,process:{env:{}}});
 assert.equal(moduleState.exports({config:app}),app);
 assert.match(out['apps/mobile/src/lib/runtimeEnvironmentCore.ts'],/finalAttestationSha256/);
 assert.doesNotMatch(out['apps/mobile/src/lib/runtimeEnvironmentCore.ts'],/REVIEWED_NATIVE_ORIGIN_PIN_NOT_AUTHORIZED/);
 assert.match(out['apps/mobile/src/lib/runtimeEnvironment.ts'],/runtime\.selectReviewBeforeImport\(\)/);
 assert.match(files['apps/mobile/src/lib/runtimeEnvironmentCore.ts'],/REVIEWED_NATIVE_ORIGIN_PIN_NOT_AUTHORIZED/);
 assert.equal(JSON.parse(files[paths[0]]).main,'expo-router/entry');
});
test('entry fails closed before loading the isolated sign-in UI and never loads the router',()=>{
 const entry=planOverlay(files,revision)['apps/mobile/review-isolated-entry.js'];
 for(const mode of ['ordinary','apple-review']){
  const calls=[];let registered=false;const screen=()=>{};
  const require=name=>{calls.push(name);
   if(name==='react-native-url-polyfill/auto')return {};
   if(name==='./src/lib/runtimeEnvironment')return {nativeEnvironment:()=>({mode})};
   if(name==='expo')return {registerRootComponent:s=>{assert.equal(s,screen);registered=true;}};
   if(name==='./review-isolated-sign-in')return {default:screen};throw Error(name);
  };
  if(mode==='ordinary')assert.throws(()=>runInNewContext(entry,{require}));
  else assert.doesNotThrow(()=>runInNewContext(entry,{require}));
  assert.equal(registered,mode==='apple-review');
  assert.deepEqual(calls,mode==='ordinary'?['react-native-url-polyfill/auto','./src/lib/runtimeEnvironment']:['react-native-url-polyfill/auto','./src/lib/runtimeEnvironment','expo','./review-isolated-sign-in']);
 }
});
test('the real isolated latch accepts only the pinned context',async()=>{
 const dir=mkdtempSync(resolve(tmpdir(),'hc-native-review-'));
 try{
  const out=planOverlay(files,revision),corePath='apps/mobile/src/lib/runtimeEnvironmentCore.ts',authPath='lib/auth/apple-review-context.ts';
  for(const [p,s] of [[corePath,out[corePath]],[authPath,readFileSync(resolve(root,authPath),'utf8')]]){
   const full=resolve(dir,p);mkdirSync(dirname(full),{recursive:true});writeFileSync(full,s);
  }
  const {createNativeRuntimeLatch}=await import(pathToFileURL(resolve(dir,corePath)).href);
  const line=out['apps/mobile/src/lib/runtimeEnvironment.ts'].split('\n').find(l=>l.startsWith('const runtime ='));
  const config=JSON.parse(line.slice('const runtime = createNativeRuntimeLatch({}, '.length,-2));
  const latch=createNativeRuntimeLatch({},config),selected=latch.selectReviewBeforeImport();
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
test('materialization creates a new archive checkout and refuses existing or dirty targets',()=>{
 const tmp=mkdtempSync(resolve(tmpdir(),'hc-overlay-cli-')),src=resolve(tmp,'source'),dest=resolve(tmp,'isolated');
 try{
  mkdirSync(src);
  for(const p of [...paths,'ops/app-review-native-isolated/materialize.mjs','ops/app-review-native-isolated/sign-in.template.txt']){
   const full=resolve(src,p);mkdirSync(dirname(full),{recursive:true});writeFileSync(full,readFileSync(resolve(root,p)));
  }
  const git=(...args)=>execFileSync('git',['-C',src,...args],{encoding:'utf8'}).trim();
  git('init','-q');git('add','.');git('-c','user.name=Fixture','-c','user.email=fixture@example.test','commit','-qm','Fixture');
  const sha=git('rev-parse','HEAD'),script=resolve(src,'ops/app-review-native-isolated/materialize.mjs');
  const run=(target,rev=sha)=>execFileSync(process.execPath,[script,'--create-isolated-checkout',target,rev],{stdio:'pipe'});
  assert.throws(()=>run(src));assert.throws(()=>run(dest,'a'.repeat(40)));
  symlinkSync(src,resolve(tmp,'link'));assert.throws(()=>run(resolve(tmp,'link')));
  const other=resolve(tmp,'other');mkdirSync(other);execFileSync('git',['-C',other,'init','-q']);
  assert.throws(()=>run(resolve(other,'new-checkout')));
  run(dest);assert.equal(existsSync(resolve(dest,'.git')),false);
  assert.equal(JSON.parse(readFileSync(resolve(dest,'apps/mobile/package.json'),'utf8')).main,'./review-isolated-entry.js');
  assert.equal(git('status','--porcelain'),'');assert.throws(()=>run(dest));
  writeFileSync(resolve(src,'untracked'),'dirty');assert.throws(()=>run(resolve(tmp,'another')));
 }finally{rmSync(tmp,{recursive:true,force:true});}
});

test('the auth-only screen does not persist credentials and ends only the current session',()=>{
 const source=readFileSync(resolve(root,'ops/app-review-native-isolated/sign-in.template.txt'),'utf8');
 assert.match(source,/persistSession:false/);assert.match(source,/autoRefreshToken:false/);
 assert.doesNotMatch(source,/SecureStore|scope:'global'|scope:'others'/);
 assert.match(source,/signOut\(\{scope:'local'\}\)/);
 assert.match(source,/auth\.getUser\(session\.access_token\)/);
});

test('isolated sign-in transport permits only password login, user verification and local logout',async()=>{
 const source=readFileSync(resolve(root,'ops/app-review-native-isolated/sign-in.template.txt'),'utf8');
 const start=source.indexOf('export function isolatedAuthFetch('),end=source.indexOf('\nconst runtime=');
 assert.ok(start>=0&&end>start);
 const js=stripTypeScriptTypes(source.slice(start,end));
 const {isolatedAuthFetch}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
 assert.match(source,/isolatedAuthFetch\(context\.database,createReviewSupabaseFetch\(runtime\)\)/);
 const database='https://oibsppyngtbfaitlxlvl.supabase.co',calls=[];
 const fetcher=isolatedAuthFetch(database,async(input,init)=>{calls.push([input,init]);return new Response(null,{status:204});});
 for(const [path,method] of [['/auth/v1/token?grant_type=password','POST'],['/auth/v1/user','GET'],['/auth/v1/logout?scope=local','POST']]){
  await fetcher(database+path,{method});
 }
 assert.equal(calls.length,3);
 for(const [path,method] of [
  ['/auth/v1/token?grant_type=refresh_token','POST'],['/auth/v1/logout','POST'],
  ['/auth/v1/logout?scope=global','POST'],['/auth/v1/logout?scope=others','POST'],
  ['/auth/v1/logout?scope=local&scope=global','POST'],['/auth/v1/user','PUT'],
  ['/rest/v1/rpc/confirm_active_account_session','POST'],['/rest/v1/rpc/app_review_own_profile_read','POST'],
  ['/rest/v1/rpc/app_review_directory_read','POST'],['/rest/v1/rpc/app_review_home_text_feed_read','POST'],
  ['/storage/v1/object/test','GET'],['https://other.example/auth/v1/user','GET']
 ]){
  const url=path.startsWith('https:')?path:database+path;
  await assert.rejects(fetcher(url,{method}));
 }
 assert.equal(calls.length,3);
 await fetcher(new Request(database+'/auth/v1/user'));
 assert.equal(calls.length,4);
});
