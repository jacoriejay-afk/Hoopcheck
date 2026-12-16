import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const src=read("../src/native/privateVideoCapture.ts"),exports={};
vm.runInNewContext(ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:id=>{assert.equal(id,"../lib/native2/contracts");return {NATIVE2_ENABLED:{highlightCamera:false,verificationVideo:false}};}});
test("highlight capture requires paid membership; verification remains player-only",()=>{
 const enabled={highlightCamera:true,verificationVideo:true};
 for(const p of ["highlight","verification"]){
  assert.equal(exports.privateCaptureAllowed(p,"player","ios",true),false);
  assert.equal(exports.privateCaptureAllowed(p,"player","ios",true,enabled,false),p==="verification");
  assert.equal(exports.privateCaptureAllowed(p,"player","ios",true,enabled,true),true);
  assert.equal(exports.privateCaptureAllowed(p,"fan","ios",true,enabled,true),p==="highlight");
  assert.equal(exports.privateCaptureAllowed(p,"player","web",true,enabled),false);
  assert.equal(exports.privateCaptureAllowed(p,"player","windows",true,enabled),false);
  assert.equal(exports.privateCaptureAllowed(p,"player","android",true,enabled,true),true);
  assert.equal(exports.privateCaptureAllowed(p,"player","ios",false,enabled,true),false);
 }
});
test("private camera keeps existing capture bounds and never publishes or shares raw footage",()=>{
 const screen=read("../components/PrivateVideoCapture.tsx"),camera=read("../components/HoopCheckCamera.native.tsx");
 assert.match(screen,/privateCaptureAllowed\(/);
 assert.match(screen,/HoopCheckCamera videoOnly/);
 assert.match(screen,/return retainVideo\(capture\.video\.uri\)/);
 assert.match(screen,/function retainVideo\(source:string\)\{\s*try\{const video=prepareCameraVideo\(source\)/);
 assert.match(screen,/if\(purpose!=="highlight"\|\|lock.current\|\|open!==null\|\|!current\(epoch\)\)return;/);
 assert.match(screen,/discardCameraFile\(previous\)/);
 assert.match(screen,/onAuthStateChange/);
 assert.match(screen,/if\(state!=="background"\)return;/);
 assert.match(screen,/if\(purpose!=="highlight"\)\{clear\(\);return;\}/);
 assert.match(screen,/generation\.current\+\+;uploadAbort\.current\?\.abort\(\);captureEpoch\.current\.invalidate\(\);setOpen\(null\)/);
 // Explicit, gated verification staging is the sole network exception.
 const start=screen.indexOf(" async function submit(){"),end=screen.indexOf(" function accept(",start);
 assert.ok(start>=0&&end>start);
 const submit=screen.slice(start,end),local=screen.slice(0,start)+screen.slice(end);
 assert.doesNotMatch(local,/\.from\(|\.rpc\(|fetch\(|shareAsync|uploadAsync|uploadToSignedUrl/);
 assert.doesNotMatch(screen,/\.rpc\(|fetch\(|shareAsync|uploadAsync|\.getPublicUrl\(/);
 assert.match(submit,/purpose!=="verification"\|\|!nativeVerificationSubmissionEnabled\|\|!consent/);
 assert.match(submit,/\.from\("player_verification_requests"\)\.select\("id"\)\.eq\("user_id",owner\)\.eq\("status","pending"\)/);
 assert.match(submit,/await sameSession\(\);\s+const result=await operation\(\(\)=>supabase\.storage\.from\(verificationStagingBucket\)\.uploadToSignedUrl\(grant.path,grant.token,bytes,\{contentType:video.type,upsert:false\}\)/);
 assert.match(submit,/await sameSession\(\);\s+discard\(\)/);
 assert.match(submit,/attempted.current=true;setUploadAttempted\(true\)/);
 assert.match(screen,/disabled=\{busy\|\|!consent\|\|uploadAttempted\}/);
 assert.match(camera,/verification\|\|videoOnly\?"video":photoOnly\?"picture":null/);
 assert.match(camera,/mode,setMode\] = useState<CameraMode>\(fixedMode\?\?"picture"\)/);
 assert.match(camera,/maxDuration:CAMERA_MAX_SECONDS,maxFileSize:CAMERA_MAX_BYTES/);
});

test("camera epochs reject late close and capture callbacks from previous openings",()=>{
 const guard=exports.createCaptureEpoch();
 const first=guard.begin();assert.equal(guard.matches(first),true);
 guard.invalidate();assert.equal(guard.matches(first),false);
 const second=guard.begin();assert.notEqual(first,second);assert.equal(guard.matches(first),false);assert.equal(guard.matches(second),true);
 guard.invalidate();assert.equal(guard.matches(second),false);
});
test("private camera binds its mounted instance to a capture epoch and invalidates on cleanup",()=>{
 const screen=read("../components/PrivateVideoCapture.tsx");
 assert.match(screen,/setOpen\(captureEpoch.current.begin\(\)\)/);
 assert.match(screen,/!captureEpoch.current.matches\(epoch\)/);
 assert.match(screen,/key=\{open\}/);
 assert.match(screen,/if\(captureEpoch.current.matches\(open\)\)/);
 assert.match(screen,/onCapture=\{capture=>accept\(open,capture\)\}/);
 assert.match(screen,/generation.current\+\+;uploadAbort.current\?\.abort\(\);captureEpoch.current.invalidate\(\);discard\(\)/);
 const camera=read("../components/HoopCheckCamera.native.tsx");
 assert.match(camera,/if\(raw&&!accepted\)discardCameraFile\(raw\)/);
});

test("highlight preview and explicit share use only the branded receipt and current session",()=>{
 const screen=read("../components/PrivateVideoCapture.tsx"),bridge=read("../src/native/highlightExport.ts");
 assert.match(screen,/purpose!=="highlight"\|\|!highlightRendererAvailable\(\)\|\|!consent/);
 assert.match(screen,/receipt.sourceUri!==local/);
 assert.match(screen,/token!==brandToken.current/);
 assert.match(screen,/await renderPrivateHighlight\(local,scope\)/);
 assert.match(screen,/await sharePrivateHighlight\(receipt,scope\)/);
 assert.match(screen,/uri=\{branded\?\.uri\?\?uri\}/);
 assert.match(screen,/discardBranded\(\);setBranded\(null\)/);
 assert.match(bridge,/trustedReceipts.has\(receipt\)/);
 assert.match(bridge,/await Sharing.shareAsync\(receipt.uri/);
 assert.doesNotMatch(bridge,/\.from\(|\.rpc\(|fetch\(|uploadAsync|uploadToSignedUrl/);
});

test("highlight recording does not mount when branded export renderer is missing",()=>{
 const screen=read("../components/PrivateVideoCapture.tsx");
 const guard=screen.indexOf('if(purpose==="highlight"&&!highlightRendererAvailable())');
 assert.ok(guard>=0&&guard<screen.indexOf("return <CaptureContent"));
});

test("private submission bounds non-cooperative native operations while preserving uncertain-write handling",()=>{
 const source=read("../components/PrivateVideoCapture.tsx");
 const submit=source.slice(source.indexOf(" async function submit(){"),source.indexOf(" function accept("));
 assert.match(submit,/awaitVerificationOperation\(task,controller\.signal\)/);
 assert.match(submit,/await operation\(\(\)=>readWithDeadline\(\(\)=>supabase\.auth\.getUser\(token\)\)\)/);
 assert.match(submit,/await operation\(\(\)=>new File\(local\)\.arrayBuffer\(\)\)/);
 assert.match(submit,/await operation\(\(\)=>supabase\.from\("player_verification_requests"\)/);
 assert.match(submit,/await operation\(\(\)=>supabase\.storage\.from\(verificationStagingBucket\)/);
 assert.match(submit,/attempted\.current=true;setUploadAttempted\(true\)/);
 assert.match(submit,/attempted\.current\?feedback\("uploadUnconfirmed"\)/);
 assert.match(read("../../../lib/mobile-copy/social-feedback-copy.ts"),/The upload couldn’t be confirmed\. Do not retry immediately\./);
 assert.match(submit,/finally\{[\s\S]*?lock\.current=false/);
});

// The recording lease and the press identity are independent: native
// operations stay bound to their originating preview, while a long-press
// release cannot become a second tap-to-start event.
test("camera recording guards stale views, permission races and repeated close",()=>{
 const camera=read("../components/HoopCheckCamera.native.tsx");
 assert.match(camera,/const lease=createCameraRecordingLease\(\(\)=>\{if\(camera.current===view\)view.stopRecording\(\);\}/);
 assert.match(camera,/recordingLease.current=lease/);
 assert.match(camera,/if\(recordingLease.current===lease\)\{\s*recordingLease.current=null/);
 assert.match(camera,/audioRequest.current\|\|AppState.currentState!=="active"/);
 assert.match(camera,/finally \{audioRequest.current=false;/);
 assert.match(camera,/if\(closing.current\)return;/);
 assert.match(camera,/onPressIn=\{\(\)=>\{pressWasHold.current=false;\}\}/);
 assert.match(camera,/if\(pressWasHold.current\)return;/);
 assert.match(camera,/disabled=\{!ready\|\|audioPending\|\|stopping\|\|\(busy&&!recording\)\}/);
 assert.match(camera,/disabled=\{busy\} selected=\{torch\}/);
});
