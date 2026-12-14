import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url),"utf8");

test("Orange Glass applies the approved wordmark and court artwork to Home and HoopFeed",()=>{
  for(const path of ["../app/dashboard.tsx","../app/feed.tsx"]) {
    const page=read(path);
    assert.match(page,/<CourtMasthead>/);
    assert.match(page,/<BrandLogo markFirst fit bright \/>/);
  }
  const mark=read("../components/BrandLogo.tsx"), masthead=read("../components/CourtMasthead.tsx");
  assert.match(mark,/bright \? "#FFFFFF"/);
  assert.match(masthead,/<Svg[\s\S]*?<Circle[\s\S]*?<Path/);
  function luminance(color){
    return [0,2,4].reduce((l,start,index)=>{
      const val=parseInt(color.slice(start,start+2),16)/255;
      return l+[.2126,.7152,.0722][index]*(val<=.04045?val/12.92:((val+.055)/1.055)**2.4);
    },0);
  }
  const colors=masthead.match(/\["#[A-F0-9]{6}", "#[A-F0-9]{6}"\]/g).flatMap(v=>JSON.parse(v));
  for(const color of colors)assert.ok(1.05/(luminance(color.slice(1))+.05)>=4.5, color+" cannot carry white text");
});

test("the masthead keeps the real alerts, chat, gated camera and Feed tabs",()=>{
  const feed=read("../app/feed.tsx");
  assert.match(feed,/accessibilityLabel="Open alerts"[^\n]*tab:"activity"/);
  assert.match(feed,/accessibilityLabel="Open messages"[^\n]*tab:"chat"/);
  assert.match(feed,/NATIVE2_ENABLED.highlightCamera&&Platform.OS!=="web"/);
  assert.match(feed,/\["all","explore","saved","reels"\]/);
});
