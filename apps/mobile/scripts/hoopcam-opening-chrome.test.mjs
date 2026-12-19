import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const shell = readFileSync(new URL("../app/_layout.tsx", import.meta.url),"utf8");
const camera = readFileSync(new URL("../components/HoopCheckCamera.native.tsx", import.meta.url),"utf8");
test("iPhone capture presents with a reduced-motion aware fade; the camera mounts without chrome animation callbacks",()=>{
  assert.match(shell,/name="account\/highlight-camera" options=\{\{ title: "HoopCam", animation: "none" \}\}/);
  assert.match(camera,/animationType=\{reduceCameraMotion\?"none":Platform\.OS==="ios"\?"fade":"slide"\}/);
  assert.match(camera,/const cameraChromeEntrance = FadeIn\.duration\(Math\.min\(motion\.fade,110\)\)\.easing\(motion\.easeOut\)/);
  assert.match(camera,/entering=\{!reduceCameraMotion&&Platform\.OS==="ios"\?cameraChromeEntrance:undefined\}/);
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
