import {courtChrome,courtChromeOpacity} from "../src/native/courtChrome.ts";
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
  assert.match(masthead,/<GlassSurface[^>]+navigation branded court/);
  const glass=read("../components/GlassSurface.tsx");
  assert.match(glass,/courtColors/);
  assert.match(read("../components/TabBar.tsx"),/<GlassSurface navigation branded court/);
  for (const id of ["account","notifications","index"]) assert.match(read(`../app/${id}.tsx`),/<GlassSurface navigation branded court/);
  const rgb = hex => [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
  const luminance = components => components.reduce((l,raw,i)=>{
    const val=raw/255;
    return l+[.2126,.7152,.0722][i]*(val<=.04045?val/12.92:((val+.055)/1.055)**2.4);
  },0);
  for (const bg of [...courtChrome.dark,...courtChrome.light]) for (const material of ["clear","tinted","system","solid"]) {
    const strength=courtChromeOpacity(material==="solid",material);
    const brightestBehindGlass=rgb(bg).map(channel=>channel*strength+255*(1-strength));
    for(const ink of [courtChrome.ink,courtChrome.quiet]) assert.ok((luminance(rgb(ink))+.05)/(luminance(brightestBehindGlass)+.05)>=4.5,`${ink} on ${bg} (${material})`);
  }

});

test("the masthead keeps the real alerts, chat, gated camera and Feed tabs",()=>{
  const feed=read("../app/feed.tsx");
  assert.match(feed,/accessibilityLabel="Open alerts"[^\n]*tab:"activity"/);
  assert.match(feed,/accessibilityLabel="Open messages"[^\n]*tab:"chat"/);
  assert.match(feed,/NATIVE2_ENABLED.highlightCamera&&Platform.OS!=="web"/);
  assert.match(feed,/\["all","explore","saved","reels"\]/);
});
