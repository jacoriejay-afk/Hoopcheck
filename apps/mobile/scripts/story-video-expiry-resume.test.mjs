import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source = readFileSync(new URL("../components/StoryVideo.tsx", import.meta.url), "utf8");
const viewer = readFileSync(new URL("../components/HoopStoryViewer.tsx", import.meta.url), "utf8");
const playback = readFileSync(new URL("../src/native/storyPlayback.ts", import.meta.url), "utf8");
test("native player resume listener checks authoritative Story expiry before calling play", () => {
 const callback = source.match(/const sync=(.*);\n    sync\(\);/)?.[1];
 const expiryHelper = playback.match(/export function storyExpiryRemaining\(expiresAt:string,now:number\) \{([\s\S]*?)\n\}/)?.[1];
 assert.ok(callback && expiryHelper);
 assert.match(viewer,/expiresAt:current\.expires_at/);
 const decide = new Function("controls", "AppState", "player", "Date", "storyExpiryRemaining", `(${callback})();`);
 const remaining = new Function("expiresAt", "now", expiryHelper);
 const expiresAt = "2026-12-19T19:30:00.000Z";
 const t = Date.parse(expiresAt);
 for (const [now,state,playing,want] of [[t-1,"active",true,"play"],[t,"active",true,"pause"],[t+1,"active",true,"pause"],[t-1,"background",true,"pause"],[t-1,"active",false,"pause"],[t-1,"active",true,"play"]]) {
   const calls=[];
   decide({playing,expiresAt}, {currentState:state}, {play:()=>calls.push("play"),pause:()=>calls.push("pause")}, {now:()=>now}, remaining);
   assert.deepEqual(calls,[want]);
 }
});
