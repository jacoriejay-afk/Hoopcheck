import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import {createNativeRuntimeLatch} from '../src/lib/runtimeEnvironmentCore.ts';
import {createPinnedFixtureLatch} from './review-runtime-pinned-fixture.mjs';
import {createReviewSupabaseFetch,blockedReviewRealtimeTransport} from '../src/lib/reviewSupabaseFetch.ts';
import {nativeCapabilityAllowed,requireNativeCapability} from '../src/lib/reviewCapabilityBoundary.ts';
import {playerMarketQaOrigin} from '../../../lib/player-market/player-market-qa.mjs';
const prod=createNativeRuntimeLatch({supabaseUrl:'https://ucbdceaieyenljcwlhnj.supabase.co',supabaseKey:'ordinary-key',apiOrigin:'https://hoopcheck.online'}).read();
const qaApi='https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app',qaDb='https://oibsppyngtbfaitlxlvl.supabase.co',key='sb_publishable_disconnected_fixture';
const review=createPinnedFixtureLatch({}, {database:qaDb,api:qaApi,approvedApi:qaApi,publishableKey:key,approvedPublishableKey:key}).selectReviewBeforeImport();
const user='11111111-1111-4111-8111-111111111111',session='22222222-2222-4222-8222-222222222222';
const now=Math.floor(Date.now()/1000);
const token=extra=>'head.'+Buffer.from(JSON.stringify({iss:review.review.issuer,sub:user,session_id:session,aud:'authenticated',
 role:'authenticated',is_anonymous:false,aal:'aal1',iat:now-2,exp:now+500,...extra})).toString('base64url')+'.fixture';
const headers=(auth=token({}),apikey=key)=>({apikey,Authorization:'Bearer '+auth});
function compile(path,imports){
 const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const out={exports:{}};new Function('require','exports','module',code)(name=>{assert.ok(name in imports,name);return imports[name]},out.exports,out);return out.exports;
}
const capability={nativeCapabilityAllowed,requireNativeCapability};
const runtime=selected=>({'../lib/runtimeEnvironment.ts':{nativeEnvironment:()=>selected},'../lib/reviewCapabilityBoundary':capability});
test('existing ordinary capability gates are unchanged; isolated Review generic effects all remain held',()=>{
 for(const action of ['player-market','publication','private-media','first-party-api','data-export','direct-storage','realtime','external-navigation','device-files']){
  assert.equal(nativeCapabilityAllowed(prod,action),true);
  assert.doesNotThrow(()=>requireNativeCapability(prod,action));
  assert.equal(nativeCapabilityAllowed(review,action),false);
  assert.throws(()=>requireNativeCapability(review,action),/isolated review/);
 }
});
test('shared Review Supabase transport allows only signed isolated Auth and active-session proof',async()=>{
 const calls=[];
 const request=createReviewSupabaseFetch(review,async(url,init)=>{
  calls.push([url,init]);return {url,redirected:false,ok:true,status:200};
 });
 for(const [path,method,bearer] of [
  ['/auth/v1/token?grant_type=password','POST',key],['/auth/v1/token?grant_type=refresh_token','POST',key],
  ['/auth/v1/user','GET',token({})],['/auth/v1/logout?scope=local','POST',token({})],
  ['/auth/v1/factors/'+session+'/challenge','POST',token({})],['/auth/v1/factors/'+session+'/verify','POST',token({})],
  ['/rest/v1/rpc/confirm_active_account_session','POST',token({})],
 ])await request(qaDb+path,{method,headers:headers(bearer)});
 assert.equal(calls.length,7);
 assert.ok(calls.every(([,init])=>init.redirect==='error'&&init.credentials==='omit'));
 for(const [url,method,h] of [
  [prod.supabaseUrl+'/auth/v1/user','GET',headers()],
  [qaDb+'/auth/v1/user','GET',headers(token({iss:prod.supabaseUrl+'/auth/v1'}))],
  [qaDb+'/auth/v1/token?grant_type=password','POST',headers('foreign-key')],
  [qaDb+'/auth/v1/token?grant_type=password','POST',headers(key,'wrong-public-key')],
  [qaDb+'/auth/v1/token?grant_type=id_token','POST',headers(key)],
  [qaDb+'/auth/v1/signup','POST',headers(key)],[qaDb+'/auth/v1/user','PUT',headers()],
  [qaDb+'/rest/v1/profiles','GET',headers()],[qaDb+'/rest/v1/membership_entitlements','GET',headers()],
  [qaDb+'/rest/v1/rpc/anything_else','POST',headers()],
  [qaDb+'/storage/v1/object/sign/private/object','POST',headers()],
  [qaDb+'/storage/v1/object/private/object','GET',headers()],
  [qaDb+'/functions/v1/push','POST',headers()], [qaDb+'/auth/v1/user?unreviewed=1','GET',headers()],
 ])await assert.rejects(request(url,{method,headers:h}));
 assert.equal(calls.length,7);
});
test('Review Supabase returns no redirected or wrong-origin response and sockets never connect',async()=>{
 for(const response of [{url:prod.supabaseUrl+'/auth/v1/user',redirected:false},{url:qaDb+'/auth/v1/user',redirected:true}]){
  const request=createReviewSupabaseFetch(review,async()=>response);
  await assert.rejects(request(qaDb+'/auth/v1/user',{method:'GET',headers:headers()}));
 }
 let opened=0;const previous=globalThis.WebSocket;
 try{
  globalThis.WebSocket=class Socket{constructor(){opened++}};
  const Held=blockedReviewRealtimeTransport();
  assert.throws(()=>new Held('wss://realtime.example.test/socket'),/Realtime is unavailable/);assert.equal(opened,0);
 }finally{globalThis.WebSocket=previous;}
});
test('actual generic native adapters refuse all Review calls before Expo fetch, even on the isolated host',async()=>{
 let calls=0;const fake=async(url,init)=>{calls++;assert.equal(init.redirect,'error');assert.equal(init.credentials,'omit');
  return {url,redirected:false,ok:true,status:200}};
 const load=selected=>compile('../src/native/firstPartyJsonFetch.ts',{...runtime(selected),'expo/fetch':{fetch:fake}});
 const names=['firstPartyJsonFetch','firstPartyTextFormFetch','firstPartyMediaFetch','firstPartyPhotoReadFetch','firstPartyExportMediaFetch'];
 for(const name of names){
  const init={headers:{Authorization:'Bearer '+token({})},cache:'no-store',redirect:'error'};
  await assert.rejects(load(review)[name](qaApi+'/api/private-media',init),/isolated review/);
  await assert.rejects(load(review)[name](prod.apiOrigin+'/api/private-media',init),/isolated review/);
 }
 assert.equal(calls,0);
 for(const name of names)await load(prod)[name](prod.apiOrigin+'/api/private-media',{headers:{},cache:'no-store',redirect:'error'});
 assert.equal(calls,5);
});
test('actual Player Market availability and transport factory do not construct a production transport in Review',async()=>{
 let constructed=0,sessions=0;
 const load=selected=>compile('../src/native/playerMarketTransport.ts',{...runtime(selected),
  './firstPartyJsonFetch':{firstPartyJsonFetch:()=>{throw Error('network must not run')}},
  '../../../../lib/player-market/player-market-qa.mjs':{playerMarketQaOrigin},
  '../../../../lib/player-market/player-market-transport.mjs':{createMarketTransport:opts=>{constructed++;return async()=>({ok:opts.enabled})}},
  '../lib/supabase':{supabaseConfigurationError:null,supabase:{auth:{getSession:async()=>{sessions++;return {data:{session:null}}}}}},
 });
 const keys=['EXPO_PUBLIC_HOOPCHECK_PLAYER_MARKET_ENABLED','EXPO_PUBLIC_HOOPCHECK_PLAYER_MARKET_QA'];
 const old=Object.fromEntries(keys.map(k=>[k,process.env[k]]));
 try{
  process.env.EXPO_PUBLIC_HOOPCHECK_PLAYER_MARKET_ENABLED='true';
  process.env.EXPO_PUBLIC_HOOPCHECK_PLAYER_MARKET_QA='true';
  const held=load(review);assert.equal(held.nativeMarketAvailability(),'held');
  const result=await held.nativeMarketTransport(user)({action:'jobs'});assert.equal(result.ok,false);
  assert.equal(constructed,0);assert.equal(sessions,0);
  delete process.env.EXPO_PUBLIC_HOOPCHECK_PLAYER_MARKET_QA;
  const ordinary=load(prod);assert.equal(ordinary.nativeMarketAvailability(),'ready');
  await ordinary.nativeMarketTransport(user)({action:'jobs'});assert.equal(constructed,1);
 }finally{for(const[k,v]of Object.entries(old))v===undefined?delete process.env[k]:process.env[k]=v}
});
test('actual publication journal refuses Review send/recovery before local keys or mutations',async()=>{
 let reads=0,writes=0,mutations=0;
 const load=selected=>compile('../src/native/publicationReceipt.ts',{...runtime(selected),
  react:{},'./readDeadline':{readWithDeadline:async fn=>fn()},'expo-crypto':{randomUUID:()=>user},
  './firstPartyJsonFetch':{firstPartyJsonFetch:()=>{mutations++;throw Error('must not mutate')}},
  '../lib/scopedAsyncStorage':{default:{getItem:async()=>{reads++;return null},setItem:async()=>{writes++},removeItem:async()=>{writes++}}},
  './publicationReceiptCore':{publicationStorageKey:()=>{reads++;return 'fixture'},sendJournaledPublication:()=>{writes++;throw Error('must not journal')}},
 });
 const held=load(review);
 await assert.rejects(held.sendWithPublicationReceipt(user,async()=>{mutations++}),/isolated review/);
 await assert.rejects(held.recoverNativePublicationDetails(qaApi,user,token({})),/isolated review/);
 assert.deepEqual([reads,writes,mutations],[0,0,0]);
});

test('the bypass-prone direct SDKs and native Expo readers are explicitly fenced before construction or send',()=>{
 const contracts=[
  ['../components/NativeClubClaim.tsx',/async function run\(submit:boolean\)\{\s*if\(nativeEnvironment\(\).mode!=="ordinary"\)return;[\s\S]*?const client=createClient/],
  ['../components/NativeProfessionalVerification.tsx',/if\(nativeEnvironment\(\).mode!=="ordinary"\|\|!active[\s\S]*?const client=createClient/],
  ['../app/sign-up.tsx',/if \(nativeEnvironment\(\).mode !== "ordinary"\) \{ setErrorMessage[\s\S]*?fetch\(new URL/],
  ['../components/AppleSignIn.ios.tsx',/if \(nativeEnvironment\(\).mode !== "ordinary" \|\| disabled[\s\S]*?AppleAuthentication\.signInAsync/],
  ['../app/account/delete.tsx',/const enabled = nativeEnvironment\(\).mode === "ordinary"[\s\S]*?async function ownRequest[\s\S]*?if\(nativeEnvironment\(\).mode!=="ordinary"\)throw/],
  ['../components/NativeShareCard.tsx',/function endpoint[\s\S]*?if\(nativeEnvironment\(\).mode!=="ordinary"\)throw[\s\S]*?expoFetch/],
  ['../components/PrivateCoverPhoto.tsx',/const enabled=nativeEnvironment\(\).mode==="ordinary"&&process.env/],
  ['../components/chat/PrivateGroupMediaPanel.tsx',/const nativeFetch=[\s\S]*?if\(nativeEnvironment\(\).mode!=="ordinary"\)throw[\s\S]*?expoFetch/],
  ['../app/feed.tsx',/if\(nativeEnvironment\(\).mode!=="ordinary"\|\|!checkPost[\s\S]*?await guardNativeRawHttp\(\(\)=>attachmentFetch/],
  ['../components/NativeCaptcha.tsx',/const runtime = nativeEnvironment\(\);\s*const challengeUrl = nativeCaptchaUrl\(runtime.review\)/],
  ['../src/native/telemetry.ts',/const dsn = nativeEnvironment\(\).mode === "ordinary" \?/],
 ];
 for(const [file,fence] of contracts)assert.match(readFileSync(new URL(file,import.meta.url),'utf8'),fence,file);
});
