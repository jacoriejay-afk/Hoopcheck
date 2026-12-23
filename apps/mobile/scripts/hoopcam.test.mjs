import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {touchDistance,pinchZoom,isDoubleTap} from "../src/native/hoopCamGestures.ts";
test("HoopCam pinch zoom is bounded and handles invalid touch distances",()=>{
 assert.equal(touchDistance([{pageX:0,pageY:0}]),0);
 assert.equal(touchDistance([{pageX:0,pageY:0},{pageX:3,pageY:4}]),5);
 assert.equal(pinchZoom(.3,100,100),.3);
 assert.ok(pinchZoom(.3,100,200)>.3);
 assert.ok(pinchZoom(.3,100,50)<.3);
 assert.equal(pinchZoom(.9,100,400),1);
 assert.equal(pinchZoom(.1,100,25),0);
 assert.equal(pinchZoom(.3,0,100),.3);
 assert.equal(pinchZoom(NaN,100,100),0);
});
test("HoopCam double tap is bounded",()=>{
 assert.equal(isDoubleTap(0,200),false);
 assert.equal(isDoubleTap(1000,1280),true);
 assert.equal(isDoubleTap(1000,1281),false);
 assert.equal(isDoubleTap(1000,999),false);
});
test("HoopCam branding does not change existing private capture activation or route",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 const screen=read("../components/PrivateVideoCapture.tsx");
 const camera=read("../components/HoopCheckCamera.native.tsx");
 assert.match(screen,/privateCaptureAllowed\(/);
 assert.match(screen,/<HoopCheckCamera key=\{open\}/);
 assert.doesNotMatch(screen,/requestVerificationUpload|uploadToSignedUrl/);
 assert.match(camera,/!verification\?<View testID="hoopcam-gesture-surface"/);
 assert.match(camera,/maxDuration:CAMERA_MAX_SECONDS,maxFileSize:CAMERA_MAX_BYTES/);
 for(const path of ["../app/account.tsx","../app/_layout.tsx","../src/native/mainDock.ts"])assert.match(read(path),/HoopCam/);
});

test("pinch camera changes are coalesced and canceled across capture lifecycle",()=>{
 const source=readFileSync(new URL("../components/HoopCheckCamera.native.tsx",import.meta.url),"utf8");
 assert.match(source,/const zoomFrame=useMemo\(\(\)=>createFramePreview<number>\(requestAnimationFrame,cancelAnimationFrame/);
 assert.match(source,/g.pendingZoom=next;zoomFrame.queue\(next\)/);
 assert.match(source,/if\(g.multi\)\{const final=g.pendingZoom;cancelZoom\(\);if\(final!==null\)setZoom\(final\)/);
 assert.match(source,/cancelZoom\(\);feedback\(\);captureLock.current.lock\(\)/);
 assert.match(source,/cancelZoom\(\);needsPreviewRecovery.current=true/);
 assert.match(source,/alive.current=false;cancelZoom\(\);subscription.remove\(\)/);
 assert.match(source,/onResponderTerminate=\{\(\)=>\{cancelZoom\(\)/);
});
