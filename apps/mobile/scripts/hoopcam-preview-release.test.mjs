import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {createHoopCamPreviewLifetime} from "../src/native/hoopCamPreviewLifetime.ts";
const require=createRequire(import.meta.url),React=require("react"),ts=require("typescript");
const {act,create}=require("react-test-renderer");
const source=readFileSync(new URL("../components/HoopCamVideoPreview.tsx",import.meta.url),"utf8");
globalThis.IS_REACT_ACT_ENVIRONMENT=true;

test("failed, unattached preview frees its native player and file while its screen remains mounted",async()=>{
 const events=[];
 const life=createHoopCamPreviewLifetime();
 let playerId=0;
 const state={currentState:"active",addEventListener:()=>({remove:()=>events.push("remove-app-state")})};
 function createVideoPlayer(){
  const id=++playerId;events.push("create-"+id);
  return {duration:1,currentTime:0,addListener:()=>({remove:()=>events.push("remove-"+id)}),
   pause(){events.push("pause-"+id);},release(){events.push("release-"+id);},
   async replaceAsync(uri){events.push("replace-"+uri);if(uri==="bad")throw Error("load failed");}};
 }
 const previewModule={exports:{}};
 const runtime=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 function deps(name){
  if(name==="expo-video")return {createVideoPlayer,VideoView:"NativeVideoView"};
  if(name==="react-native")return {StyleSheet:{absoluteFill:{}},View:"View",AppState:state,Platform:{OS:"ios"}};
  if(name.endsWith("/hoopCamPreviewLifetime"))return {hoopCamPreviewLifetime:life};
  return require(name);
 }
 new Function("require","module","exports",runtime)(deps,previewModule,previewModule.exports);
 const {HoopCamVideoPreview}=previewModule.exports;
 const props={editing:true,onFailure:()=>events.push("failure"),onPlayback:()=>{},onHandle:()=>{}};
 let failed,working;
 try{
  await act(async()=>{failed=create(React.createElement(HoopCamVideoPreview,{...props,uri:"bad"}));});
  assert.equal(failed.root.findAllByType("NativeVideoView").length,0);
  assert.ok(events.includes("failure"));
  assert.deepEqual(events.filter(e=>e.startsWith("release")),["release-1"],"release the unattached failed player immediately");
  life.discard("bad",()=>events.push("discard-bad"));
  assert.equal(events.at(-1),"discard-bad");
  await act(async()=>{working=create(React.createElement(HoopCamVideoPreview,{...props,uri:"good"}));});
  assert.equal(working.root.findAllByType("NativeVideoView").length,1,"the next preview can open while failure UI is still mounted");
  assert.ok(events.indexOf("release-1")<events.indexOf("create-2"));
  assert.equal(events.includes("release-2"),false,"never release an attached player");
  await act(async()=>{working.unmount();working=null;});
  assert.equal(events.at(-1),"release-2");
 }finally{
  await act(async()=>{working?.unmount();failed?.unmount();});
 }
});
