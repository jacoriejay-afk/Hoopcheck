import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { eligibleCuratedReels, reelCatalogDeadline, shouldPlaySignedReel, shouldRenewReelCatalog, reelPageMode, reelPageIndex } from "../src/native/nativeReelViewer.ts";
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
 assert.match(viewer,/readNativeReelCatalog\(supabase, origin, owner, controller.signal, active, firstPartyJsonFetch\)/);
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
 assert.match(viewer,/Reflect\.set\(player,"muted",!active\|\|scrolling\|\|muted\|\|AppState\.currentState!=="active"\)/);
});

test("playback requires requested foreground state and a valid unexpired grant",()=>{
 assert.equal(shouldPlaySignedReel(true,"active",now+90001,now),true);
 for(const state of ["background","inactive",null]) assert.equal(shouldPlaySignedReel(true,state,now+600000,now),false);
 assert.equal(shouldPlaySignedReel(false,"active",now+600000,now),false);
 for(const expiry of [now+90000,now,NaN,Infinity]) assert.equal(shouldPlaySignedReel(true,"active",expiry,now),false);
});
test("viewer reports initial and subsequent player status with one player component and bounded adjacent preload",()=>{
 const viewer=readFileSync(new URL("../components/CuratedReels.tsx",import.meta.url),"utf8");
 assert.match(viewer,/observe\(player.status\)/);
 assert.match(viewer,/statusChange/);
 assert.match(viewer,/Loading video…/);
 assert.match(viewer,/shouldPlaySignedReel\(active&&playing&&!scrolling,AppState.currentState,reel.source.expiresAt,Date.now\(\)\)/);
 assert.equal((viewer.match(/useVideoPlayer\(/g)||[]).length,1);
});

test("catalog renewal is limited to a live foreground grant and normal refresh events",()=>{
 for(const reason of ["deadline","token-refresh"]){
  assert.equal(shouldRenewReelCatalog(reason,true,false,"active"),true);
  assert.equal(shouldRenewReelCatalog(reason,false,false,"active"),false);
  assert.equal(shouldRenewReelCatalog(reason,true,true,"active"),false);
  assert.equal(shouldRenewReelCatalog(reason,true,false,"background"),false);
 }
 for(const reason of ["signed-out","user-updated","error","signed-in"])assert.equal(shouldRenewReelCatalog(reason,true,false,"active"),false);
 const viewer=readFileSync(new URL("../components/CuratedReels.tsx",import.meta.url),"utf8");
 assert.match(viewer,/expiry = setTimeout\(\(\) => renew\("deadline"\), deadline - now\)/);
 assert.match(viewer,/event === "TOKEN_REFRESHED"/);
 assert.match(viewer,/controller\.abort\(\); clearTimeout\(expiry\);\s*setState\(\{ kind: "loading" \}\);\s*setRevision/);
});

test("social Reel controls use only the selected authorized catalog and real player state",()=>{
 const viewer=readFileSync(new URL("../components/CuratedReels.tsx",import.meta.url),"utf8");
 assert.match(viewer,/accessibilityLabel=\{playing\?"Pause Reel":"Play Reel"\}/);
 assert.match(viewer,/onPress=\{\(\)=>setPlaying\(value=>!value\)\}/);
 assert.match(viewer,/accessibilityLabel="Next Reel"/);
 assert.match(viewer,/disabled=\{index>=posts.length-1\|\|scrolling\}/);
 assert.match(viewer,/onPress=\{\(\)=>move\(index\+1\)\}/);
 assert.match(viewer,/eligibleCuratedReels\(state.posts, hiddenIds, excludedAuthors, now\)/);
});

test("vertical paging selects one player and at most one forward preload",()=>{
 assert.equal(reelPageIndex(650,600,4),1);assert.equal(reelPageIndex(-50,600,4),0);assert.equal(reelPageIndex(9000,600,4),3);
 assert.deepEqual([0,1,2,3].map(i=>reelPageMode(i,1,4,true,now+1000,now)),["poster","play","preload","poster"]);
 assert.equal(reelPageMode(1,1,4,false,now+1000,now),"poster");assert.equal(reelPageMode(2,1,4,true,now,now),"poster");
});
