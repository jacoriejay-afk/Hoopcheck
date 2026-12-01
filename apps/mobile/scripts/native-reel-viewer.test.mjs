import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { eligibleCuratedReels, reelCatalogDeadline } from "../src/native/nativeReelViewer.ts";
const now=1000000;
const row=(id,authorId,expiresAt=now+600000)=>({id,authorId,source:{expiresAt}});
test("viewer excludes hidden and blocked creators without exposing expired streams",()=>{
 const posts=[row("a","x"),row("b","y"),row("c","z",now+90000),row("d","q")];
 assert.deepEqual(eligibleCuratedReels(posts,["A"],["Y"],now).map(p=>p.id),["d"]);
});
test("local grant expires before provider token and never exceeds two minutes",()=>{
 assert.equal(reelCatalogDeadline([row("a","x",now+95000)],now),now+5000);
 assert.equal(reelCatalogDeadline([row("a","x")],now),now+120000);
 assert.equal(reelCatalogDeadline([],now),now+120000);
});
test("ordinary feed preserves hold; signed viewer mounts only within verified foreground account scope",()=>{
 const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
 const viewer=readFileSync(new URL("../components/CuratedReels.tsx",import.meta.url),"utf8");
 assert.match(feed,/nativeCuratedReelsEnabled && uid && focused && blocksVerified/);
 assert.match(feed,/hoopreels-provider-hold/);
 assert.match(viewer,/readNativeReelCatalog\(supabase, origin, owner, controller.signal, active\)/);
 assert.match(viewer,/uri: reel.source.hlsUrl, contentType: "hls", useCaching: false/);
 assert.match(viewer,/allowsPictureInPicture=\{false\}/);
 assert.match(viewer,/auth.onAuthStateChange/);
 assert.match(viewer,/clearTimeout\(expiry\)/);
 assert.doesNotMatch(viewer,/FeedMedia|video_url|AsyncStorage/);
});

test("Metro can resolve shared signed source validation and mute remains user controlled",()=>{
 const metro=readFileSync(new URL("../metro.config.js",import.meta.url),"utf8");
 const viewer=readFileSync(new URL("../components/CuratedReels.tsx",import.meta.url),"utf8");
 assert.match(metro,/path\.resolve\(__dirname, "\.\.\/\.\.\/lib\/hoopreels"\)/);
 assert.match(viewer,/p\.muted = true/);
 assert.match(viewer,/player\.muted = !muted;\s*setMuted\(!muted\);/);
});
