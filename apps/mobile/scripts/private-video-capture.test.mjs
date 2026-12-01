import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const src=read("../src/native/privateVideoCapture.ts"),exports={};
vm.runInNewContext(ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:id=>{assert.equal(id,"../lib/native2/contracts");return {NATIVE2_ENABLED:{highlightCamera:false,verificationVideo:false}};}});
test("both private recording features remain off and require player account and native camera",()=>{
 const enabled={highlightCamera:true,verificationVideo:true};
 for(const p of ["highlight","verification"]){
  assert.equal(exports.privateCaptureAllowed(p,"player","ios",true),false);
  assert.equal(exports.privateCaptureAllowed(p,"player","ios",true,enabled),true);
  assert.equal(exports.privateCaptureAllowed(p,"fan","ios",true,enabled),false);
  assert.equal(exports.privateCaptureAllowed(p,"player","web",true,enabled),false);
  assert.equal(exports.privateCaptureAllowed(p,"player","ios",false,enabled),false);
 }
});
test("private camera keeps existing capture bounds and never publishes or shares",()=>{
 const screen=read("../components/PrivateVideoCapture.tsx"),camera=read("../components/HoopCheckCamera.native.tsx");
 assert.match(screen,/privateCaptureAllowed\(/);
 assert.match(screen,/HoopCheckCamera videoOnly/);
 assert.match(screen,/prepareCameraVideo\(capture\.video\.uri\)/);
 assert.match(screen,/discardCameraFile\(previous\)/);
 assert.match(screen,/onAuthStateChange/);
 assert.match(screen,/state==="background"/);
 assert.doesNotMatch(screen,/\.from\(|\.rpc\(|fetch\(|shareAsync|uploadAsync/);
 assert.match(camera,/videoOnly\?"video":"picture"/);
 assert.match(camera,/maxDuration:CAMERA_MAX_SECONDS,maxFileSize:CAMERA_MAX_BYTES/);
});
