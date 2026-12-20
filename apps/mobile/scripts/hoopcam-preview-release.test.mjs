import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {createHoopCamPreviewLifetime,waitForHoopCamForeground} from "../src/native/hoopCamPreviewLifetime.ts";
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
  if(name.endsWith("/hoopCamPreviewLifetime"))return {hoopCamPreviewLifetime:life,waitForHoopCamForeground};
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

for(const scenario of ["queued inactive","load resolves inactive","leave while waiting"]){
 test("same-clip video preview lifecycle: "+scenario,async()=>{
  const life=createHoopCamPreviewLifetime(),events=[],listeners=new Set();
  const state={currentState:scenario==="load resolves inactive"?"active":"inactive",
   addEventListener(_event,cb){listeners.add(cb);return {remove:()=>listeners.delete(cb)};}};
  const change=value=>{state.currentState=value;for(const cb of [...listeners])cb(value);};
  let finishLoad;
  const loading=new Promise(resolve=>{finishLoad=resolve;});
  function createVideoPlayer(){
   events.push("created");
   return {duration:10,currentTime:0,addListener:()=>({remove(){}}),
    pause(){events.push("paused");},release(){events.push("released");},
    replaceAsync(){events.push("load started");return loading;}};
  }
  const previewModule={exports:{}};
  const runtime=ts.transpileModule(source,{compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  function deps(name){
   if(name==="expo-video")return {createVideoPlayer,VideoView:"NativeVideoView"};
   if(name==="react-native")return {StyleSheet:{absoluteFill:{}},View:"View",AppState:state,Platform:{OS:"ios"}};
   if(name.endsWith("/hoopCamPreviewLifetime"))return {hoopCamPreviewLifetime:life,waitForHoopCamForeground};
   return require(name);
  }
  new Function("require","module","exports",runtime)(deps,previewModule,previewModule.exports);
  let screen;
  const props={uri:"same-clip",editing:true,onFailure:()=>events.push("failed"),onPlayback:()=>{},onHandle:()=>{}};
  const views=()=>screen.root.findAllByType("NativeVideoView").length;
  try{
   await act(async()=>{screen=create(React.createElement(previewModule.exports.HoopCamVideoPreview,props));});
   if(scenario==="load resolves inactive"){
    assert.equal(events[1],"load started");
    await act(async()=>{change("inactive");finishLoad();});
   }else{
    assert.deepEqual(events,[],"wait before creating a native player");
    finishLoad();
   }
   assert.equal(views(),0,"never attach while suspended");
   if(scenario==="leave while waiting"){
    life.discard("same-clip",()=>events.push("discarded"));
    await act(async()=>{screen.unmount();screen=undefined;});
    // Resume only after React has committed the unmount and run its cleanup.
    await act(async()=>{change("active");});
    assert.deepEqual(events,["discarded"],"cancelled wait must release the file without creating a player");
   }else{
    await act(async()=>{change("active");});
    assert.equal(views(),1,"same clip must attach on return without editing the URI");
    assert.equal(events.filter(e=>e==="created").length,1);
    assert.equal(events.includes("failed"),false);
    await act(async()=>{screen.unmount();screen=undefined;});
    assert.ok(events.includes("released"));
   }
   assert.equal(listeners.size,0);
  }finally{await act(async()=>{screen?.unmount();});}
 });
}
