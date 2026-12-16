import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { eligibleCuratedReels, reelCatalogDeadline, shouldPlaySignedReel, shouldRenewReelCatalog } from "../src/native/nativeReelViewer.ts";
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
 assert.match(viewer,/readNativeReelCatalog\(supabase, origin, owner, controller.signal, active, firstPartyJsonFetch, nativeCuratedReelsEnabled, requestedReel\)/);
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

test("playback requires requested foreground state and a valid unexpired grant",()=>{
 assert.equal(shouldPlaySignedReel(true,"active",now+90001,now),true);
 for(const state of ["background","inactive",null]) assert.equal(shouldPlaySignedReel(true,state,now+600000,now),false);
 assert.equal(shouldPlaySignedReel(false,"active",now+600000,now),false);
 for(const expiry of [now+90000,now,NaN,Infinity]) assert.equal(shouldPlaySignedReel(true,"active",expiry,now),false);
});
test("viewer reports initial and subsequent player status without adding a second player",()=>{
 const viewer=readFileSync(new URL("../components/CuratedReels.tsx",import.meta.url),"utf8");
 assert.match(viewer,/observe\(player.status\)/);
 assert.match(viewer,/statusChange/);
 assert.match(viewer,/ct\("loadingVideo"\)/);
 assert.match(viewer,/shouldPlaySignedReel\(playing && !holding, AppState.currentState, reel.source.expiresAt, Date.now\(\)\)/);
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
 assert.match(viewer,/accessibilityLabel=\{ct\(playing\?"pauseReel":"playReel"\)\}/);
 assert.equal((viewer.match(/onPress=\{togglePlayback\}/g)||[]).length,2);
 assert.match(viewer,/playbackStatus==="readyToPlay"\?<GestureDetector gesture=\{swipe\} touchAction="pan-y"><Pressable accessible=\{false\} focusable=\{false\}/);
 assert.match(viewer,/if\(now>=authorizationDeadline\|\|!shouldPlaySignedReel\(true,AppState.currentState,reel.source.expiresAt,now\)\)return/);
 assert.match(viewer,/setPlaying\(value=>!value\)/);
 assert.match(viewer,/onLongPress=\{\(\)=>\{if\(playing\)\{haptic\("tab"\);setHolding\(true\);\}\}\}/);
 assert.match(viewer,/onPressOut=\{\(\)=>setHolding\(false\)\}/);
 assert.match(viewer,/eligibleCuratedReels\(\[target\], hiddenIds, excludedAuthors, dispatchTime\)/);
 assert.doesNotMatch(viewer,/toggleFeedCheck|tapToCheck|onDoubleTap/);
 assert.match(viewer,/accessibilityLabel=\{ct\("nextReel"\)\}/);
 assert.match(viewer,/disabled=\{index>=posts.length-1\}/);
 assert.match(viewer,/setSelected\(posts\[index\+1\]\?\.id\?\?null\)/);
 assert.match(viewer,/eligibleCuratedReels\(state.posts, hiddenIds, excludedAuthors, now\)/);
});

test("Reel sharing uses only canonical post ID and current authorized catalog; retry preserves selection",()=>{const viewer=readFileSync(new URL("../components/CuratedReels.tsx",import.meta.url),"utf8");assert.ok(viewer.includes('const path=reelSharePath(reel.id)')&&viewer.includes('message:"https://hoopcheck.online"+path')&&viewer.includes('state.deadline<=Date.now()')&&viewer.includes('eligibleCuratedReels([reel],hiddenIds,excludedAuthors,Date.now())')&&viewer.includes('setState({ kind: "loading" }); setRevision')&&viewer.includes('if(reelId)setSelected(reelId)'));assert.doesNotMatch(viewer,/Share\.share\([^\n]*hlsUrl/);});
