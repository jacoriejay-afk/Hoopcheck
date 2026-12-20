import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const shell = readFileSync(new URL("../app/_layout.tsx", import.meta.url),"utf8");
const camera = readFileSync(new URL("../components/HoopCheckCamera.native.tsx", import.meta.url),"utf8");
test("iPhone capture mounts above the dock and waits for the first preview before mounting capture controls",()=>{
  assert.match(shell,/name="account\/highlight-camera"[^\n]+animation:"none"[^\n]+headerShown:[^\n]+capture!=="1"/);
  assert.match(shell,/pathname\.replace\([^\n]+\) !== mainDockRoutes\.camera \? <TabBar/);
  assert.match(camera,/animationType=\{combined\|\|reduceCameraMotion\?"none":Platform\.OS==="ios"\?"fade":"slide"\}/);
  assert.match(camera,/const cameraChromeEntrance = FadeIn\.duration\(Math\.min\(motion\.fade,110\)\)\.easing\(motion\.easeOut\)/);
  assert.match(camera,/entering=\{!reduceCameraMotion&&Platform\.OS==="ios"\?cameraChromeEntrance:undefined\}/);
  assert.match(camera,/onCameraReady=\{[^\n]+setPreviewPresented\(true\)/);
  assert.match(camera,/\{!combined\|\|previewPresented\?<SafeAreaView pointerEvents="box-none"/);
  assert.match(camera,/setTimeout\(\(\)=>setSensorWait\(true\),220\)/);
  assert.match(camera,/!sensorWait&&!previewFailed\?<BrandMomentMark/);
  assert.ok(camera.indexOf("<CameraView")<camera.indexOf('entering={!reduceCameraMotion'));
  assert.doesNotMatch(camera,/cameraChromeEntrance[^;\n]*withCallback/);
});
test("Camera actions remain labeled and have thumb-sized targets and readable pressed and selected states",()=>{
  const icon=camera.slice(camera.indexOf("function IconControl"),camera.indexOf("const AnimatedCircle"));
  assert.match(icon,/accessibilityLabel=\{label\}/);
  assert.match(icon,/accessibilityState=\{\{disabled,selected\}\}/);
  assert.match(icon,/width:48,height:48/);
  assert.match(icon,/selected\?"#121212":"#fff"/);
  assert.match(icon,/opacity:disabled\?\.4:pressed\?\.75:1/);
});
