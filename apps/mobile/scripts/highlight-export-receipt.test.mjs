import { ordinaryRawEffects, isRawEffectModule } from "./review-raw-effects-fixture.mjs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
const require=createRequire(import.meta.url),ts=require("typescript");
function compile(name,imports,env={},timer=setTimeout){
 const code=ts.transpileModule(readFileSync(new URL("../src/native/"+name,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};vm.runInNewContext(code,{exports,require:name=>isRawEffectModule(name)?ordinaryRawEffects:imports(name),process:{env},setTimeout:timer,clearTimeout});return exports;
}
const source="file:///cache/original.mov",owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
function fixture({enabled=true,platform="ios",rendererAvailable=true,timer=setTimeout}={}){
 const files=new Map([[source,100]]),shares=[],deleted=[],control={availability:async()=>true,raw:null,renderHook:()=>{}};
 let serial=0;
 class File {constructor(...parts){this.uri=parts.join("/");}get exists(){return files.has(this.uri);}get size(){return files.get(this.uri);}}
 const policy=compile("highlightExportPolicy.ts",()=>{throw Error("unexpected import");},{EXPO_PUBLIC_HOOPCHECK_HIGHLIGHT_EXPORT_ENABLED:enabled?"true":"false"});
 const renderer={async render(input,output){
  files.set(output,200);
  control.raw={uri:output,sourceUri:input,brandRevision:policy.HIGHLIGHT_BRAND_REVISION,watermarkApplied:true,endCardApplied:true,width:720,height:1280,durationSeconds:12,sourceDurationSeconds:10,sizeBytes:200,contentType:"video/mp4"};
  await control.renderHook();return control.raw;
 }};
 renderer.renderEdited=async(input,output,preset,caption)=>{const result=await renderer.render(input,output);return {...result,editPreset:preset,editCaption:caption};};
 const bridge=compile("highlightExport.ts",name=>{
  if(name==="expo-modules-core")return {requireOptionalNativeModule:()=>rendererAvailable?renderer:null};
  if(name==="expo-file-system")return {File,Paths:{cache:"file:///cache"}};
  if(name==="expo-crypto")return {randomUUID:()=>"fixture-"+(++serial)};
  if(name==="react-native")return {Platform:{OS:platform}};
  if(name==="expo-sharing")return {isAvailableAsync:()=>control.availability(),shareAsync:async(uri,options)=>{shares.push({uri,options});}};
  if(name==="./cameraCapture")return {discardCameraFile:uri=>{deleted.push(uri);files.delete(uri);},isCameraCacheFile:uri=>uri.startsWith("file:///cache/"),prepareCameraVideo:uri=>({uri,type:"video/quicktime"})};
  if(name==="./highlightExportPolicy")return policy;
  if(name==="./hoopCamEdit")return compile("hoopCamEdit.ts",()=>{throw Error("unexpected editor import");});
  throw Error("unexpected module "+name);
 },{},timer);
 const scope=(extra={})=>({owner,role:"player",paidMembership:true,purpose:"highlight",consent:true,stillCurrent:async()=>true,...extra});
 return {bridge,scope,files,shares,deleted,control,render:()=>bridge.renderPrivateHighlight(source,scope())};
}
test("verified owner may explicitly share only the branded output; discard clears it",async()=>{
 const f=fixture(),r=await f.render();await f.bridge.sharePrivateHighlight(r,f.scope());assert.equal(f.shares.length,1);assert.equal(f.shares[0].uri,r.uri);assert.equal(f.shares[0].options.mimeType,"video/mp4");f.bridge.discardPrivateHighlight(r);assert.equal(f.files.has(r.uri),false);assert.equal(f.files.has(source),true);await assert.rejects(f.bridge.sharePrivateHighlight(r,f.scope()));
});
test("forged copy and raw original never reach sharing",async()=>{
 const f=fixture(),r=await f.render();await assert.rejects(f.bridge.sharePrivateHighlight({...r},f.scope()));await assert.rejects(f.bridge.sharePrivateHighlight({...r,uri:source},f.scope()));assert.equal(f.shares.length,0);
});
test("receipt cannot be shared by a different account even with an otherwise current session",async()=>{
 const f=fixture(),r=await f.render();await assert.rejects(f.bridge.sharePrivateHighlight(r,f.scope({owner:other})));assert.equal(f.shares.length,0);
});
test("native receipt is copied and frozen, so subsequent mutations cannot redirect export",async()=>{
 const f=fixture(),r=await f.render(),output=r.uri;f.files.set("file:///cache/unbranded.mp4",200);f.control.raw.uri="file:///cache/unbranded.mp4";assert.equal(r.uri,output);assert.equal(Object.isFrozen(r),true);assert.throws(()=>{r.uri="file:///cache/unbranded.mp4";},TypeError);await f.bridge.sharePrivateHighlight(r,f.scope());assert.equal(f.shares[0].uri,output);
});
test("discard during availability check prevents delivery to the share sheet",async()=>{
 const f=fixture(),r=await f.render();f.control.availability=async()=>{f.bridge.discardPrivateHighlight(r);return true;};await assert.rejects(f.bridge.sharePrivateHighlight(r,f.scope()));assert.equal(f.shares.length,0);
});
test("discard during final session verification prevents sharing",async()=>{
 const f=fixture(),r=await f.render();let checks=0;await assert.rejects(f.bridge.sharePrivateHighlight(r,f.scope({stillCurrent:async()=>{if(++checks===2)f.bridge.discardPrivateHighlight(r);return true;}})));assert.equal(f.shares.length,0);
});
test("changed file size during availability check prevents sharing",async()=>{
 const f=fixture(),r=await f.render();f.control.availability=async()=>{f.files.set(r.uri,201);return true;};await assert.rejects(f.bridge.sharePrivateHighlight(r,f.scope()));assert.equal(f.shares.length,0);
});
test("removed output during final render verification never produces a trusted receipt",async()=>{
 const f=fixture();let checks=0;await assert.rejects(f.bridge.renderPrivateHighlight(source,f.scope({stillCurrent:async()=>{if(++checks===2)f.files.delete(f.control.raw.uri);return true;}})));assert.equal(f.shares.length,0);assert.equal(f.files.has(source),true);
});
test("concurrent sharing attempts cannot open duplicate share sheets",async()=>{
 const f=fixture(),r=await f.render();let unblock;let entered;const ready=new Promise(resolve=>{entered=resolve;});f.control.availability=()=>{entered();return new Promise(resolve=>{unblock=resolve;});};const first=f.bridge.sharePrivateHighlight(r,f.scope());await ready;
 // Settle the competing call promptly; release both if original behavior also enters availability.
 f.control.availability=async()=>true;const second=await Promise.allSettled([f.bridge.sharePrivateHighlight(r,f.scope())]);unblock(true);await first;
 assert.equal(second[0].status,"rejected");assert.equal(f.shares.length,1);
});
test("denied current session and unavailable share capability remain fail closed",async()=>{
 const f=fixture(),r=await f.render();await assert.rejects(f.bridge.sharePrivateHighlight(r,f.scope({stillCurrent:async()=>false})));f.control.availability=async()=>false;await assert.rejects(f.bridge.sharePrivateHighlight(r,f.scope()));assert.equal(f.shares.length,0);
});
test("disabled release, missing renderer, unknown role, unpaid player and missing consent cannot render",async()=>{
 for(const options of [{enabled:false},{rendererAvailable:false},{platform:"web"}]){const f=fixture(options);await assert.rejects(f.render());assert.equal(f.control.raw,null);}
 const f=fixture();for(const extra of [{role:"unknown"},{paidMembership:false},{purpose:"verification"},{consent:false}])await assert.rejects(f.bridge.renderPrivateHighlight(source,f.scope(extra)));assert.equal(f.control.raw,null);
});
test("render cancellation cleans output while preserving original",async()=>{
 const f=fixture();let checks=0;await assert.rejects(f.bridge.renderPrivateHighlight(source,f.scope({stillCurrent:async()=>++checks===1})));assert.equal(f.files.has(source),true);assert.equal(f.files.has(f.control.raw.uri),false);assert.equal(f.deleted.length,1);
});
test("owner mutation while rendering does not transfer the receipt",async()=>{
 const f=fixture(),scope=f.scope();f.control.renderHook=()=>{scope.owner=other;};await assert.rejects(f.bridge.renderPrivateHighlight(source,scope));assert.equal(f.files.has(f.control.raw.uri),false);
});

test("aborted native render settles, blocks competing renders and cleans late output",{timeout:2000},async()=>{
 const f=fixture(),controller=new AbortController();let entered,release;
 const started=new Promise(resolve=>{entered=resolve;});
 f.control.renderHook=()=>{entered();return new Promise(resolve=>{release=resolve;});};
 const pending=f.bridge.renderPrivateHighlight(source,f.scope({signal:controller.signal}));
 await started;const output=f.control.raw.uri;controller.abort();await assert.rejects(pending);
 await assert.rejects(f.render());assert.equal(f.shares.length,0);
 // Simulate a native renderer that writes again even after JS cancels.
 f.files.set(output,200);release();await new Promise(resolve=>setImmediate(resolve));
 assert.equal(f.files.has(output),false);assert.equal(f.files.has(source),true);
 f.control.renderHook=()=>{};const receipt=await f.render();await f.bridge.sharePrivateHighlight(receipt,f.scope());assert.equal(f.shares.length,1);
});
test("render deadline handles a native job that ignores cancellation",{timeout:2000},async()=>{
 let fire,entered,release;const f=fixture({timer:fn=>{fire=fn;return setTimeout(()=>{},120000);}});
 const started=new Promise(resolve=>{entered=resolve;});
 f.control.renderHook=()=>{entered();return new Promise(resolve=>{release=resolve;});};
 const pending=f.render();await started;const output=f.control.raw.uri;fire();await assert.rejects(pending);
 assert.equal(f.shares.length,0);f.files.set(output,200);release();await new Promise(resolve=>setImmediate(resolve));assert.equal(f.files.has(output),false);
});
test("already cancelled render never enters native module",async()=>{
 const f=fixture(),ctrl=new AbortController();ctrl.abort();await assert.rejects(f.bridge.renderPrivateHighlight(source,f.scope({signal:ctrl.signal})));assert.equal(f.control.raw,null);
});

test("edited render shares the cancellation lock and late-file cleanup",{timeout:2000},async()=>{
 const f=fixture(),c=new AbortController();let entered,release;
 const started=new Promise(r=>{entered=r;});f.control.renderHook=()=>{entered();return new Promise(r=>{release=r;});};
 const work=f.bridge.renderPrivateHighlight(source,f.scope({signal:c.signal,edit:{preset:"gameday",caption:"Fixture"}}));
 await started;const output=f.control.raw.uri;c.abort();await assert.rejects(work);await assert.rejects(f.render());
 f.files.set(output,200);release();await new Promise(r=>setImmediate(r));assert.equal(f.files.has(output),false);
 f.control.renderHook=()=>{};const receipt=await f.bridge.renderPrivateHighlight(source,f.scope({edit:{preset:"gameday",caption:"Fixture"}}));assert.equal(receipt.uri!==source,true);
});
