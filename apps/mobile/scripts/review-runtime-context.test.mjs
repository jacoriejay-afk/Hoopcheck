import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, readdirSync } from 'node:fs';
import ts from 'typescript';
import { createNativeRuntimeLatch, nativeScopedStorageKey, reviewStoragePrefix } from '../src/lib/runtimeEnvironmentCore.ts';
import { REVIEW_SUPABASE_ORIGIN } from '../../../lib/auth/apple-review-context.ts';
const normal={supabaseUrl:' https://ordinary.test ',supabaseKey:'ordinary-key',apiOrigin:' https://hoopcheck.online/ '};
const api='https://review.example.test',reviewKey='sb_publishable_disconnected_fixture';
const reviewConfig={database:REVIEW_SUPABASE_ORIGIN,api,approvedApi:api,publishableKey:reviewKey,approvedPublishableKey:reviewKey};
test('ordinary config is unchanged and immutable; review cannot replace a read context',()=>{
 const latch=createNativeRuntimeLatch(normal,reviewConfig);const actual=latch.read();
 assert.deepEqual(actual,{...normal,mode:'ordinary',review:null});assert.ok(Object.isFrozen(actual));
 assert.equal(nativeScopedStorageKey(actual,'sb-existing-auth-token',true),'sb-existing-auth-token');
 assert.equal(nativeScopedStorageKey(actual,'hoopcheck:account:abc',false),'hoopcheck:account:abc');
 assert.throws(()=>latch.selectReviewBeforeImport(),/separate approved/);
 const missing=createNativeRuntimeLatch(normal);assert.throws(()=>missing.selectReviewBeforeImport(),/unavailable/);
 assert.throws(()=>missing.read(),/restart is required/);
});
test('review pre-bootstrap latch uses only pinned Test origin and public key, then freezes account context',()=>{
 const mutable={...reviewConfig};const latch=createNativeRuntimeLatch(normal,mutable);
 mutable.api='https://other.example.test';mutable.approvedApi=mutable.api;
 const actual=latch.selectReviewBeforeImport();
 assert.equal(actual.supabaseUrl,REVIEW_SUPABASE_ORIGIN);assert.equal(actual.apiOrigin,api);assert.equal(actual.supabaseKey,reviewKey);
 assert.ok(Object.isFrozen(actual));assert.equal(latch.read(),actual);assert.throws(()=>latch.selectReviewBeforeImport());
 for(const value of [{database:'https://ucbdceaieyenljcwlhnj.supabase.co'},{api:'https://hoopcheck.online'},{approvedApi:'https://different.example.test'},
  {publishableKey:'sb_secret_never_allowed_here',approvedPublishableKey:'sb_secret_never_allowed_here'},
  {publishableKey:'sb_publishable_other_example'},{publishableKey:normal.supabaseKey,approvedPublishableKey:normal.supabaseKey}])
  {
   const bad=createNativeRuntimeLatch(normal,{...reviewConfig,...value});
   assert.throws(()=>bad.selectReviewBeforeImport());assert.throws(()=>bad.read(),/restart is required/);
  }
});
test('review storage separates exact owner keys, APIs and the ordinary device namespace without collisions',()=>{
 const a=createNativeRuntimeLatch(normal,reviewConfig).selectReviewBeforeImport();
 const b=createNativeRuntimeLatch(normal,{...reviewConfig,api:'https://second.example.test',approvedApi:'https://second.example.test'}).selectReviewBeforeImport();
 for(const secure of [false,true]){
  const key1='account:11111111',key2='account:22222222';
  const values=[nativeScopedStorageKey(a,key1,secure),nativeScopedStorageKey(a,key2,secure),nativeScopedStorageKey(b,key1,secure),key1];
  assert.equal(new Set(values).size,4);
  if(secure)assert.ok(values.slice(0,3).every(key=>/^[A-Za-z0-9._-]+$/.test(key)));
 }
 assert.notEqual(nativeScopedStorageKey(a,':',true),nativeScopedStorageKey(a,'003a',true));
});
function compile(path,imports){
 const source=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const out={exports:{}};new Function('require','exports','module',source)(name=>{assert.ok(name in imports,name);return imports[name]},out.exports,out);return out.exports;
}
test('core AsyncStorage wrapper hides ordinary keys and isolates removal, while ordinary adapter preserves existing keys',async()=>{
 const ordinary=createNativeRuntimeLatch(normal).read(),review=createNativeRuntimeLatch(normal,reviewConfig).selectReviewBeforeImport();
 const raw=new Map([['cache:owner-a','prod'],['foreign','unchanged']]);
 const backend={getItem:async k=>raw.get(k)??null,setItem:async(k,v)=>{raw.set(k,v)},removeItem:async k=>{raw.delete(k)},
  getAllKeys:async()=>[...raw.keys()],multiRemove:async keys=>keys.forEach(k=>raw.delete(k))};
 function adapter(runtime){return compile('../src/lib/scopedAsyncStorage.ts',{
  '@react-native-async-storage/async-storage':{default:backend},'./runtimeEnvironment.ts':{nativeEnvironment:()=>runtime},
  './runtimeEnvironmentCore.ts':{nativeScopedStorageKey, reviewStoragePrefix},
 }).default}
 const prod=adapter(ordinary),qa=adapter(review);
 assert.equal(await prod.getItem('cache:owner-a'),'prod');assert.equal(await qa.getItem('cache:owner-a'),null);
 await qa.setItem('cache:owner-a','review');await qa.setItem('cache:owner-b','other');
 assert.deepEqual(await qa.getAllKeys(),['cache:owner-a','cache:owner-b']);
 assert.deepEqual(await prod.getAllKeys(),['cache:owner-a','foreign']);
 assert.throws(()=>prod.getItem(nativeScopedStorageKey(review,'cache:owner-a',false)),/Reserved review/);
 assert.throws(()=>prod.multiRemove([nativeScopedStorageKey(review,'cache:owner-a',false)]),/Reserved review/);
 await qa.multiRemove(['cache:owner-a','foreign']);
 assert.equal(await prod.getItem('cache:owner-a'),'prod');assert.equal(await prod.getItem('foreign'),'unchanged');
 assert.equal(await qa.getItem('cache:owner-b'),'other');
 assert.equal('clear' in qa,false);
});
test('core SecureStore wrapper never returns ordinary Auth data to a Review client and preserves options',async()=>{
 const ordinary=createNativeRuntimeLatch(normal).read(),review=createNativeRuntimeLatch(normal,reviewConfig).selectReviewBeforeImport();
 const raw=new Map([['sb-auth-token','ordinary']]);const options={keychainAccessible:'device-only'};let observed;
 const backend={getItemAsync:async(k,o)=>{observed=o;return raw.get(k)??null},setItemAsync:async(k,v,o)=>{observed=o;raw.set(k,v)},
  deleteItemAsync:async(k,o)=>{observed=o;raw.delete(k)},isAvailableAsync:async()=>true,WHEN_UNLOCKED_THIS_DEVICE_ONLY:'device-only'};
 function adapter(runtime){return compile('../src/lib/scopedSecureStore.ts',{'expo-secure-store':backend,
  './runtimeEnvironment.ts':{nativeEnvironment:()=>runtime},'./runtimeEnvironmentCore.ts':{nativeScopedStorageKey, reviewStoragePrefix}})}
 const prod=adapter(ordinary),qa=adapter(review);
 assert.equal(await qa.getItemAsync('sb-auth-token',options),null);assert.equal(observed,options);
 await qa.setItemAsync('sb-auth-token','review',options);assert.equal(await qa.getItemAsync('sb-auth-token',options),'review');
 assert.equal(await prod.getItemAsync('sb-auth-token',options),'ordinary');
 assert.throws(()=>prod.getItemAsync(nativeScopedStorageKey(review,'sb-auth-token',true),options),/Reserved review/);
 await qa.deleteItemAsync('sb-auth-token',options);assert.equal(await prod.getItemAsync('sb-auth-token',options),'ordinary');
});
test('embedded source exposes only pinned default-off selection and core routes use the same runtime',()=>{
 const source=rel=>readFileSync(new URL(rel,import.meta.url),'utf8');
 const active=source('../src/lib/runtimeEnvironment.ts');
 assert.match(active,/EXPO_PUBLIC_HOOPCHECK_APP_REVIEW_ENTRY_ENABLED === "true"/);assert.match(active,/const runtime = createNativeRuntimeLatch\(\{/);assert.match(active,/selectPinnedReviewEnvironment = runtime.selectReviewBeforeImport/);
 assert.match(active,/process\.env\.EXPO_PUBLIC_SUPABASE_URL/);
 assert.match(source('../src/lib/supabase.ts'),/const runtime = nativeEnvironment\(\);[\s\S]*const supabaseUrl = runtime\.supabaseUrl/);
 assert.match(source('../src/lib/supabase.ts'),/scopedSecureStore/);
 assert.match(source('../src/native/storekit.tsx'),/runtime\.review \? reviewStoreRequest\(runtime\.review\)/);
 assert.match(source('../src/native/useNativeAccount.ts'),/readReviewSession\(runtime\.review,token\)/);
});

// Prohibit new direct native storage consumers; these are the only platform adapters.
test('all actual native storage consumers use scoped wrappers and review push cannot register on the production Expo project',()=>{
 const root=new URL('../',import.meta.url);
 const walk=dir=>readdirSync(dir,{withFileTypes:true}).flatMap(x=>x.isDirectory()?walk(new URL(x.name+'/',dir)):[new URL(x.name,dir)]);
 for(const path of ['src/','app/','components/'])for(const file of walk(new URL(path,root))){
  if(!/\.tsx?$/.test(file.pathname)||/scoped(?:AsyncStorage|SecureStore)\.ts$/.test(file.pathname))continue;
  assert.doesNotMatch(readFileSync(file,'utf8'),/from\s+['"](?:@react-native-async-storage\/async-storage|expo-secure-store)['"]/,file.pathname);
 }
 const chat=readFileSync(new URL('../src/native/nativeChatPush.tsx',import.meta.url),'utf8');
 const admin=readFileSync(new URL('../src/native/adminPushDevice.ts',import.meta.url),'utf8');
 assert.match(chat,/const accepted = nativeEnvironment\(\).mode === "ordinary" &&/);
 assert.match(admin,/adminPushSupported=nativeEnvironment\(\).mode === "ordinary" &&/);
 assert.match(admin,/async function session[\s\S]*?if\(nativeEnvironment\(\).mode !== 'ordinary'\)throw/);
});
