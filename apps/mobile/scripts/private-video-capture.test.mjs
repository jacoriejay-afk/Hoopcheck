import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const src=read("../src/native/privateVideoCapture.ts"),exports={};
vm.runInNewContext(ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require:id=>{assert.equal(id,"../lib/native2/contracts");return {NATIVE2_ENABLED:{highlightCamera:false,verificationVideo:false}};}});
test("highlight capture requires paid membership; legacy flags cannot enable retired verification capture",()=>{
 const enabled={highlightCamera:true,verificationVideo:true};
 for(const role of ["player","fan","coach"])for(const platform of ["ios","android"]){
  assert.equal(exports.privateCaptureAllowed("verification",role,platform,true,enabled,true),false);
  assert.equal(exports.privateCaptureAllowed("highlight",role,platform,true,enabled,false),false);
  assert.equal(exports.privateCaptureAllowed("highlight",role,platform,true,enabled,true),true);
 }
 for(const platform of ["web","windows"])assert.equal(exports.privateCaptureAllowed("highlight","player",platform,true,enabled,true),false);
 assert.equal(exports.privateCaptureAllowed("highlight","player","ios",false,enabled,true),false);
});
test("private camera keeps existing capture bounds and never publishes or shares raw footage",()=>{
 const screen=read("../components/PrivateVideoCapture.tsx"),camera=read("../components/HoopCheckCamera.native.tsx");
 assert.match(screen,/privateCaptureAllowed\(/);
 assert.match(screen,/<HoopCheckCamera key=\{open\}/);
 assert.match(screen,/return retainVideo\(capture\.video\.uri\)/);
 assert.match(screen,/function retainVideo\(source:string\)\{\s*try\{const video=prepareCameraVideo\(source\)/);
 assert.match(screen,/if\(purpose!=="highlight"\|\|lock.current\|\|\(open!==null&&cameraEpoch===undefined\)\|\|\(cameraEpoch!==undefined&&!captureEpoch.current.matches\(cameraEpoch\)\)\|\|!current\(epoch\)\)return;/);
 assert.match(screen,/hoopCamPreviewLifetime\.discard\(previous,\(\)=>discardCameraFile\(previous\)\)/);
 assert.match(screen,/onAuthStateChange/);
 assert.match(screen,/if\(state==="background"\|\|\(state!=="active"&&entryAbort\.current\)\)interrupt\(false\)/);
 assert.match(screen,/generation\.current\+\+;entryAbort\.current\?\.abort\(\);uploadAbort\.current\?\.abort\(\);\s*if\(closeCamera\)\{captureEpoch\.current\.invalidate\(\);setOpen\(null\)/);
 assert.doesNotMatch(screen,/\.rpc\(|fetch\(|shareAsync|uploadAsync|uploadToSignedUrl|verificationVideoSubmission|\.getPublicUrl\(/);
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
 assert.match(screen,/generation.current\+\+;entryAbort.current\?\.abort\(\);uploadAbort.current\?\.abort\(\);captureEpoch.current.invalidate\(\);discard\(\)/);
 const camera=read("../components/HoopCheckCamera.native.tsx");
 assert.match(camera,/if\(raw&&!accepted\)discardCameraFile\(raw\)/);
});

test("highlight preview and explicit share use only the branded receipt and current session",()=>{
 const screen=read("../components/PrivateVideoCapture.tsx"),bridge=read("../src/native/highlightExport.ts");
 const action=screen.slice(screen.indexOf('async function highlightAction('),screen.indexOf('async function readCurrentOwnerToken('));
 assert.match(action,/purpose!=="highlight"\|\|!highlightRendererAvailable\(\)\|\|!\(action==="render"\?approvedRender:consent\)\|\|!local\|\|lock.current\|\|!current\(epoch\)/);
 assert.match(action,/consent:action==="render"\?approvedRender:consent,stillCurrent,signal:controller.signal/);
 assert.match(action,/if\(!current\(epoch\)\|\|draft.current!==local\)return false/);
 const confirm=screen.slice(screen.indexOf('const confirmRender='),screen.indexOf('const confirmDiscardRecording='));
 assert.match(confirm,/Alert.alert\([\s\S]*ct\("exportAsk"\)/);
 assert.match(confirm,/if\(draft.current!==original\|\|!current\(epoch\)\|\|lock.current\)return;\s*setConsent\(true\);setTool\(null\);void highlightAction\("render",true\)/);
 assert.equal([...screen.matchAll(/highlightAction\("render"/g)].length,1);
 assert.match(screen,/receipt.sourceUri!==local/);
 assert.match(screen,/!brandToken\.current\|\|!sameAuthSessionToken\(brandToken\.current,token\)/);
 assert.match(screen,/await renderPrivateHighlight\(local,scope\)/);
 assert.match(screen,/await sharePrivateHighlight\(receipt,scope\)/);
 assert.match(screen,/const source=branded\?\.uri\?\?uri/);assert.match(screen,/<HoopCamVideoPreview [^>]+uri=\{source\}/);
 assert.match(screen,/discardBranded\(\);setBranded\(null\)/);
 assert.match(bridge,/trustedReceipts.has\(receipt\)/);
 assert.match(bridge,/await guardNativeExternalAction\(\(\)=>Sharing.shareAsync\(receipt.uri/);
 assert.doesNotMatch(bridge,/\.from\(|\.rpc\(|fetch\(|uploadAsync|uploadToSignedUrl/);
});

test("highlight recording does not mount when branded export renderer is missing",()=>{
 const screen=read("../components/PrivateVideoCapture.tsx");
 assert.match(screen,/const eligibleAccount=account&&privateCaptureAllowed\([^\n]+\)&&highlightRendererAvailable\(\)\?account:null/);
 assert.match(screen,/const grant=!checking&&!offline&&eligibleAccount\?eligibleAccount:null/);
 assert.match(screen,/accessVerified=\{grant!==null\}/);
 assert.match(screen,/if\(!accessVerified\)return accessPending/);
});

test("the old verification video route opens Verification Center, not a camera",()=>{
 const route=read("../app/account/verification-video.tsx");
 assert.match(route,/<Redirect href="\/account\/verification"/);
 assert.doesNotMatch(route,/PrivateVideoCapture|Submit private video/);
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
 assert.match(camera,/onPressIn=\{event=>\{[^\n]+down:true\}\);pressWasHold.current=false;\}\}/);
 assert.match(camera,/if\(pressWasHold.current\)return;/);
 assert.match(camera,/disabled=\{\(!ready&&!pendingVideo\)\|\|audioPending\|\|stopping\|\|\(busy&&!recording\)\}/);
 assert.match(camera,/disabled=\{!ready\|\|busy\} selected=\{torch\}/);
});

test("HoopCam photo opens the text editor from the canvas without losing gesture edits",()=>{
 const canvas=read("../components/HoopCamPhotoCanvas.native.tsx");
 assert.match(canvas,/<Pressable testID="hoopcam-canvas-add-text" accessibilityRole="button" accessibilityLabel=\{ct\("addText"\)\} disabled=\{blocked\} onPress=\{\(\)=>\{if\(!swipedFilter.current\)beginTyping\(\);\}\}/);
 assert.match(canvas,/<TextInput ref=\{typingInput\} autoFocus/);
 assert.match(canvas,/g\.kind==="text"&&!g\.pair&&Math\.hypot\([^\n]+<8\)\{setEdit\(g.base\);beginTyping\(\);\}else commit\(editRef.current,g.base\)/);
 assert.match(canvas,/setTool\("text"\);setTyping\(true\);typingInput.current\?\.focus\(\)/);
 assert.match(canvas,/fontFamily=\{photoFont\(label.font\)\}/);
 assert.match(canvas,/const \[fit,setFit\]=useState\(true\)/);
});
