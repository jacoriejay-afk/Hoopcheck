import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { tipOffEdgeSample,tipOffTracerWidth,tipOffSweepMs } from "../src/motion/tipOffEdge.ts";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");

test("two quiet traces move in opposite directions and are invisible at loop boundaries",()=>{
  const w=290,strip=tipOffTracerWidth(w);
  assert.equal(strip,93);
  assert.equal(tipOffTracerWidth(0),0);
  assert.equal(tipOffTracerWidth(800),96);
  assert.equal(tipOffSweepMs,8200);
  for(const edge of ["header","dock"]){
    assert.equal(tipOffEdgeSample(0,w,strip,edge).opacity,0);
    assert.equal(tipOffEdgeSample(1,w,strip,edge).opacity,0);
    assert.equal(tipOffEdgeSample(.5,w,strip,edge).opacity,1);
  }
  assert.ok(tipOffEdgeSample(.25,w,strip,"header").x<tipOffEdgeSample(.75,w,strip,"header").x);
  assert.ok(tipOffEdgeSample(.25,w,strip,"dock").x>tipOffEdgeSample(.75,w,strip,"dock").x);
});
test("one iOS-only clock is active only with eligible frontmost subscribers and stops cleanly",()=>{
  const src=read("../components/TipOffChromeMotion.tsx");
  assert.equal([...src.matchAll(/withRepeat\(withTiming/g)].length,1);
  assert.match(src,/Platform\.OS==="ios" \? <IOSChromeClock>/);
  assert.match(src,/foreground&&!reduced&&active>0/);
  assert.match(src,/cancelAnimation\(phase\)/);
  assert.match(src,/!clock\|\|reduced \? null/);
  assert.match(src,/pointerEvents="none" accessible=\{false\}/);
  assert.doesNotMatch(src,/BlurView|GlassView|scheduleOnRN/);
  assert.match(read("../app/_layout.tsx"),/<TipOffChromeClock><RootLayout \/><\/TipOffChromeClock>/);
});
test("only translucent branded top and bottom chrome opts in, not cards or the profile capsule",()=>{
  assert.match(read("../components/GlassSurface.tsx"),/liveBackdrop && branded && clearChrome && edgeTracer \? <TipOffChromeTracer/);
  assert.match(read("../components/GlassSurface.tsx"),/const liveBackdrop = chromeCanSample && !opaque && Platform\.OS === "ios"/);
  assert.match(read("../components/OrangeIdentityHeader.tsx"),/edgeTracer=\{active\?"header":false\}/);
  assert.match(read("../app/dashboard.tsx"),/edgeTracer=\{activeChrome\?"header":false\}/);
  const dock=read("../components/TabBar.tsx");
  assert.equal([...dock.matchAll(/edgeTracer=/g)].length,1);
  assert.match(dock,/testID="court-bottom-chrome" edgeTracer="dock"/);
});
