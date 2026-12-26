import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {capturePermissionAction} from "../src/native/capturePermissionAction.ts";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");

test("only a first-use permission can open the OS ask; denial routes to Settings",()=>{
  assert.equal(capturePermissionAction(null),"wait");
  assert.equal(capturePermissionAction({status:"undetermined",granted:false,canAskAgain:true}),"request");
  assert.equal(capturePermissionAction({status:"undetermined",granted:false,canAskAgain:false}),"settings");
  for(const canAskAgain of [true,false]) {
    assert.equal(capturePermissionAction({status:"denied",granted:false,canAskAgain}),"settings");
    assert.equal(capturePermissionAction({status:"granted",granted:true,canAskAgain}),"ready");
  }
});

test("native camera waits for explicit, single-flight use and reads OS status on return",()=>{
  const camera=read("../components/HoopCheckCamera.native.tsx");
  assert.equal([...camera.matchAll(/await guardNativeDeviceAction\(\(\)=>requestPermission\(\)\)/g)].length,1);
  assert.equal([...camera.matchAll(/\brequestPermission\(\)/g)].length,1);
  assert.match(camera,/async function allowCamera\(\)\{\s*if\([^\n]*cameraPermissionRequest.current[^\n]*cameraPermissionAction!=="request"[^\n]*\)return;\s*cameraPermissionRequest.current=true;/);
  assert.match(camera,/cameraPermissionAction==="settings"\?<CameraControl[^\n]*openPermissionSettings\(\)[^\n]*:<CameraControl[^\n]*allowCamera\(\)/);
  assert.match(camera,/if\(micPermissionAction==="settings"\)\{setMessage\(ct\("microphoneDenied"\)\);return;\}/);
  assert.match(camera,/if\(state==="active"\)\{\s*if\(needsPreviewRecovery.current\)\{\s*void getPermission\(\)[\s\S]*?getMicrophone\(\)/);
  assert.doesNotMatch(read("../app/index.tsx")+read("../app/sign-up.tsx"),/requestPermissionsAsync|requestCameraPermissionsAsync|requestMediaLibraryPermissionsAsync|requestMicrophone\(/);
});
