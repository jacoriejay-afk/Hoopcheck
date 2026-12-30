import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { tipOffEdgeSample,tipOffTracerWidth,tipOffSweepMs } from "../src/motion/tipOffEdge.ts";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");

test("the finite sweep retains the same path on every edge",()=>{
  for(const edge of ["header","dock"])for(const width of [60,300]){
    const sample=n=>tipOffEdgeSample(n,width,62,31,edge);
    assert.deepEqual(sample(0),sample(1));
    const points=Array.from({length:80},(_,i)=>sample(i/80));
    assert.ok(points.every(p=>p.opacity===1&&p.x>=1&&p.x<=width-1&&p.y>=1&&p.y<=61));
    assert.ok(points.some(p=>p.y<=2)&&points.some(p=>p.y>=60));
    assert.ok(points.some(p=>p.x<=2)&&points.some(p=>p.x>=width-2));
  }
  assert.equal(tipOffTracerWidth(0),0);
  assert.ok(tipOffTracerWidth(60)>0);
  assert.ok(tipOffSweepMs>0&&tipOffSweepMs<=1500);
  assert.ok(tipOffEdgeSample(.1,300,62,31,"header").x>tipOffEdgeSample(.1,300,62,31,"dock").x);
});
test("one iOS-only clock is active only with eligible frontmost subscribers and stops cleanly",()=>{
  const src=read("../components/TipOffChromeMotion.tsx");
  assert.doesNotMatch(src,/withRepeat/);
  assert.match(src,/phase\.set\(withTiming\(1,\{duration:tipOffSweepMs/);
  assert.match(src,/\[phase,running,pathname\]/);
  assert.match(src,/progress>0&&progress<1\?Math\.sin\(Math\.PI\*progress\):0/);
  assert.match(src,/Platform\.OS==="ios" \? <IOSChromeClock>/);
  assert.match(src,/foreground&&!reduced&&active>0/);
  assert.match(src,/cancelAnimation\(phase\)/);
  assert.match(src,/!clock\|\|reduced \? null/);
  assert.match(src,/pointerEvents="none" accessible=\{false\}/);
  assert.doesNotMatch(src,/BlurView|GlassView|scheduleOnRN/);
  assert.match(read("../app/_layout.tsx"),/<TipOffChromeClock><RootLayout \/><\/TipOffChromeClock>/);
});
test("only branded fixed top and bottom iOS chrome opts in, even in opaque appearance; not cards",()=>{
  assert.match(read("../components/GlassSurface.tsx"),/Platform\.OS === "ios" && navigation && fixedBackdrop && branded && clearChrome && edgeTracer \? <TipOffChromeTracer/);
  assert.match(read("../components/GlassSurface.tsx"),/const liveBackdrop = chromeCanSample && !opaque && Platform\.OS === "ios"/);
  assert.match(read("../components/OrangeIdentityHeader.tsx"),/edgeTracer=\{active\?"header":false\}/);
  assert.match(read("../app/dashboard.tsx"),/edgeTracer=\{activeChrome\?"header":false\}/);
  const dock=read("../components/TabBar.tsx");
  assert.equal([...dock.matchAll(/edgeTracer=/g)].length,2);
  assert.match(read("../components/NativePageHeader.tsx"),/edgeTracer=\{active\?"header":false\}/);
  assert.match(dock,/testID="court-bottom-chrome" edgeTracer="dock"/);
});
