import { ordinaryRawEffects, isRawEffectModule } from "./review-raw-effects-fixture.mjs";
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";
const src=readFileSync(new URL("../src/native/cameraCapture.ts",import.meta.url),"utf8");
const ui=readFileSync(new URL("../components/HoopCheckCamera.native.tsx",import.meta.url),"utf8");
const composer=readFileSync(new URL("../components/MediaPostComposer.tsx",import.meta.url),"utf8");
const pkg=JSON.parse(readFileSync(new URL("../package.json",import.meta.url),"utf8"));
const lock=JSON.parse(readFileSync(new URL("../package-lock.json",import.meta.url),"utf8"));
const config=JSON.parse(readFileSync(new URL("../app.json",import.meta.url),"utf8"));
function native(size=3000){
 const deleted=[],api={};
 const stub={Paths:{cache:{uri:"file:///private/cache/"}},File:class{constructor(uri){this.uri=uri;this.size=size;this.exists=true;}delete(){deleted.push(this.uri);}}};
 const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","exports",code)(name=>{if(isRawEffectModule(name))return ordinaryRawEffects;assert.equal(name,"expo-file-system");return stub;},api);
 return {api,deleted};
}
test("SDK54 native camera dependency and lockfile agree, with existing purpose strings",()=>{
 assert.equal(pkg.dependencies["expo-camera"],"17.0.10");assert.equal(lock.packages[""].dependencies["expo-camera"],"17.0.10");
 assert.equal(lock.packages["node_modules/expo-camera"].version,"17.0.10");
 const plugin=config.expo.plugins.find(p=>Array.isArray(p)&&p[0]==="expo-camera");
 assert.equal(plugin[1].cameraPermission,"Allow HoopCheck to take basketball photos and record videos when you choose to capture media.");
 assert.equal(plugin[1].microphonePermission,"Allow HoopCheck to record audio with videos you choose to capture.");
});
test("camera only accepts app-cache native video with allowed format and bounded bytes",()=>{
 const {api,deleted}=native();
 assert.equal(api.prepareCameraVideo("file:///private/cache/clip.mov").type,"video/quicktime");
 assert.equal(api.prepareCameraVideo("file:///private/cache/clip.mp4").type,"video/mp4");
 for(const uri of ["https://example.com/clip.mp4","file:///private/photos/clip.mp4","file:///private/cache-other/clip.mp4","file:///private/cache/../clip.mp4","file:///private/cache/clip.webm","file:///private/cache/clip.mp4?x=1"])assert.throws(()=>api.prepareCameraVideo(uri));
 assert.throws(()=>native(51*1024*1024).api.prepareCameraVideo("file:///private/cache/clip.mp4"));
 api.discardCameraFile("file:///private/photos/original.jpg");api.discardCameraFile("file:///private/cache/clip.mp4");
 assert.deepEqual(deleted,["file:///private/cache/clip.mp4"]);
});
test("dedicated preview is opt-in, explicit capture and separate moderated composer",()=>{
 assert.match(src,/EXPO_PUBLIC_HOOPCHECK_NATIVE_CAMERA_ENABLED === "true"/);
 assert.match(composer,/cameraOpen && enabled && nativeCameraEnabled && Platform.OS !== "web"/);
 assert.match(ui,/<CameraView/);assert.match(ui,/<Modal[^>]*>[\s\S]*?<SafeAreaProvider[^>]*>[\s\S]*?<SafeAreaView/);assert.match(ui,/onCameraReady/);
 assert.match(ui,/onPressOut=\{\(\)=>endShutter\(\)\}/);assert.match(ui,/if\(held.current\)stop\(\)/);
 assert.doesNotMatch(ui,/videoQuality=|codec\s*:/);
 assert.match(ui,/maxDuration:CAMERA_MAX_SECONDS,maxFileSize:CAMERA_MAX_BYTES/);
 assert.match(ui,/base64:false,skipProcessing:false/);
 assert.match(ui,/state==="background"&&verification/);assert.match(ui,/interrupted.current=true;videoOperation.current\?\.interrupt\(\);stop\(true\)/);assert.match(ui,/useFocusEffect/);
 assert.doesNotMatch(ui,/publishMediaPost|supabase|fetch\(/);
 assert.match(composer,/Review your capture and add a caption before posting/);
});

test("web camera fallback never imports the native camera package",()=>{
 const web=readFileSync(new URL("../components/HoopCheckCamera.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(web,/from ["']expo-camera["']/);
 assert.match(web,/return null/);
});

test("preview timeout and stale native frames cannot reopen the shutter",()=>{
 const {api}=native();
 const gate=api.createCameraPreviewGate();
 assert.ok(api.CAMERA_READY_DEADLINE_MS>=1&&api.CAMERA_READY_DEADLINE_MS<=15000);
 assert.equal(gate.canCapture(0),false);
 assert.equal(gate.expire(0),true);
 assert.equal(gate.ready(0),false);
 assert.equal(gate.canCapture(0),false);
 const first=gate.reset();
 assert.equal(gate.ready(first),true);
 assert.equal(gate.expire(first),false);
 assert.equal(gate.canCapture(first),true);
 const second=gate.reset();
 assert.equal(gate.canCapture(first),false);
 assert.equal(gate.ready(first),false);
 assert.equal(gate.expire(first),false);
 assert.equal(gate.fail(first),false);
 assert.equal(gate.ready(second),true);
 assert.equal(gate.fail(second),true);
 assert.equal(gate.canCapture(second),false);
 assert.match(ui,/CAMERA_READY_DEADLINE_MS[\s\S]*cameraCycle\.current\.canCapture\(previewRevision\)/);
});

test("a ready iPhone switches photo/video on its existing view; unready and Android still restart",()=>{
 const {api}=native();
 const gate=api.createCameraPreviewGate();
 assert.equal(api.keepCameraPreviewForMode("ios",gate.canCapture(0)),false);
 assert.equal(gate.ready(0),true);
 assert.equal(api.keepCameraPreviewForMode("ios",gate.canCapture(0)),true);
 assert.equal(api.keepCameraPreviewForMode("android",gate.canCapture(0)),false);
 assert.equal(gate.canCapture(0),true);
 const retry=gate.reset();
 assert.equal(gate.canCapture(0),false);
 assert.equal(gate.ready(retry),true);
 assert.match(ui,/<CameraView key=\{previewRevision\}/);
 assert.match(ui,/if\(warmCombinedVideo\)[\s\S]*startVideo\(!locked\)[\s\S]*gesture.pending=true[\s\S]*resetPreview\(\);setMode\("video"\)/);
 assert.doesNotMatch(ui,/\["picture","video"\] as const|Video mode · tap to record/);assert.match(ui,/onCameraReady=\{[\s\S]*startVideo\(!gesture.locked,true\)/);
 assert.match(ui,/function flip\(\)\{[^\n]*resetPreview\(\)/);
});

test("capture reservations outlive a React teardown, and stale photos never hand off",()=>{
 const watchdog=ui.slice(ui.indexOf("const lease=createCameraRecordingLease"),ui.indexOf("recordingLease.current=lease"));
 assert.match(watchdog,/recordingStalled.current=true;operation.interrupt\(\)/);
 assert.doesNotMatch(watchdog,/lease.finish\(|recordingLease.current=null|resetPreview\(/);
 const capture=ui.slice(ui.indexOf("async function take()"),ui.indexOf("function photo()"));
 assert.match(capture,/operation.canAdopt\(\).*AppState.currentState==="active".*camera.current===view/);
 assert.match(capture,/await preparePhoto\(picture\)[\s\S]*if\(stillCurrent\(\)\)accepted=captureRef.current/);
 assert.match(capture,/finally\s*\{[\s\S]*operation.finish\(\)/);
 const cleanupStart=ui.indexOf("return ()=>{\n      alive.current=false;cancelZoom();subscription.remove();");
 const cleanupEnd=ui.indexOf("\n  useFocusEffect",cleanupStart);
 assert.ok(cleanupStart>=0&&cleanupEnd>cleanupStart,"find exact AppState teardown before focus cleanup");
 const cleanup=ui.slice(cleanupStart,cleanupEnd);
 assert.match(cleanup,/alive.current=false;cancelZoom\(\);subscription.remove\(\)/);
 assert.match(cleanup,/photoOperation.current\?\.interrupt\(\)/);
 assert.match(cleanup,/videoOperation.current\?\.interrupt\(\)/);
 assert.doesNotMatch(cleanup,/Operation.current\?\.finish\(\)/);
});
