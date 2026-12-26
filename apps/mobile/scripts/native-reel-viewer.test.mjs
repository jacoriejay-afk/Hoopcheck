import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveAuthorizedReelStep, canUseSelectedReel, canPreloadReel, reelPageMode, reelVerticalStep, eligibleCuratedReels, reelCatalogDeadline, shouldPlaySignedReel, shouldRenewReelCatalog } from "../src/native/nativeReelViewer.ts";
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
 assert.match(viewer,/readNativeReelCatalog\(supabase, origin, owner, controller.signal, active, firstPartyJsonFetch, nativeCuratedReelsEnabled, requestedTarget\)/);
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
 assert.match(viewer,/setAudible\(audible===reel\.id\?null:reel\.id\)/);
});

test("playback requires requested foreground state and a valid unexpired grant",()=>{
 assert.equal(shouldPlaySignedReel(true,"active",now+90001,now),true);
 for(const state of ["background","inactive",null]) assert.equal(shouldPlaySignedReel(true,state,now+600000,now),false);
 assert.equal(shouldPlaySignedReel(false,"active",now+600000,now),false);
 for(const expiry of [now+90000,now,NaN,Infinity]) assert.equal(shouldPlaySignedReel(true,"active",expiry,now),false);
});
test("viewer reports initial and subsequent player status with one visible player and bounded preloading",()=>{
 const viewer=readFileSync(new URL("../components/CuratedReels.tsx",import.meta.url),"utf8");
 assert.match(viewer,/observe\(player.status\)/);
 assert.match(viewer,/statusChange/);
 assert.match(viewer,/source=\{\{uri:reel\.source\.posterUrl\}\} cachePolicy="none"/);
 assert.match(viewer,/onFirstFrameRender=\{\(\)=>setFirstFrame\(true\)\}/);
 assert.match(viewer,/canUseSelectedReel\(selected, signal, AppState.currentState, authorizationDeadline, reel.source.expiresAt, now\)/);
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
 assert.match(viewer,/controller\.abort\(\); clearTimeout\(expiry\);\s*setReady\(null\);\s*setState\(\{ kind: "loading" \}\);\s*setRevision/);
});

test("social Reel controls use only the selected authorized catalog and real player state",()=>{
 const viewer=readFileSync(new URL("../components/CuratedReels.tsx",import.meta.url),"utf8");
 assert.match(viewer,/accessibilityLabel:ct\(playing\?"pauseReel":"playReel"\)/);
 assert.match(viewer,/Gesture\.Race\(swipe,Gesture\.Exclusive\(hold,doubleTap,singleTap\)\)/);
 assert.match(viewer,/Gesture\.Tap\(\)\.numberOfTaps\(2\)/);
 assert.match(viewer,/if\(success&&canInteract\(\)\)onCheck\(\)/);
 assert.match(viewer,/setPlaying\(value=>!value\)/);
 assert.match(viewer,/\.onFinalize\(\(\)=>setHolding\(false\)\)/);
 assert.match(viewer,/<Modal visible presentationStyle="fullScreen"/);
 assert.match(viewer,/swipeScope\.current=state\.kind==="ready"&&reel\?\{reel,key:selectionKey,deadline:state\.deadline,signal:state\.signal,previous,next,hidden:hiddenIds,excluded:excludedAuthors\}/);
 assert.match(viewer,/resolveAuthorizedReelStep\(swipeScope\.current,delta,from,grant,key,AppState\.currentState,Date\.now\(\)\)/);
 assert.match(viewer,/if \(!target\) return;\s*\/\/[^\n]+\n\s*swipeScope\.current=null;\s*setSelected\(target\.id\)/);
 assert.doesNotMatch(viewer,/toggleFeedCheck|tapToCheck|onDoubleTap/);
 assert.match(viewer,/onNext=\{next\?\(\)=>step\(1,reel,activeSignal,selectionKey\):undefined\}/);
 assert.match(viewer,/if\(!reel\|\|!canWrite\|\|!canUseSelectedReel/);
 assert.match(viewer,/checkIntent\?\.reel===reel\.id&&checkIntent\.grant===activeSignal/);
 assert.match(viewer,/eligibleCuratedReels\(state.posts, hiddenIds, excludedAuthors, now\)/);
});

test("Reel sharing uses only canonical post ID and current authorized catalog; retry preserves selection",()=>{const viewer=readFileSync(new URL("../components/CuratedReels.tsx",import.meta.url),"utf8");assert.ok(viewer.includes('const path=reelSharePath(reel.id)')&&viewer.includes('message:"https://hoopcheck.online"+path')&&viewer.includes('state.deadline<=Date.now()')&&viewer.includes('eligibleCuratedReels([reel],hiddenIds,excludedAuthors,Date.now())')&&viewer.includes('setState({ kind: "loading" }); setRevision')&&viewer.includes('if(reelId){setSelected(reelId);onSelection?.(reelId);}'));assert.doesNotMatch(viewer,/Share\.share\([^\n]*hlsUrl/);});

test("foreground window allows only the selected reel and its forward neighbour before expiry",()=>{
 assert.deepEqual([0,1,2,3].map(index=>reelPageMode(index,1,4,true,now+5000,now)),["poster","play","preload","poster"]);
 for(const foreground of [false,true]) assert.equal(reelPageMode(2,1,4,foreground,now,now),"poster");
 const viewer=readFileSync(new URL("../components/CuratedReels.tsx",import.meta.url),"utf8");
 assert.match(viewer,/activeSignal && ready\?\.signal===activeSignal && ready\.id===reel\.id/);
 assert.match(viewer,/if \(!selected\) return null;\s*const playbackAccess/);
 assert.match(viewer,/signal\?\.addEventListener\("abort",silence,\{once:true\}\)/);
 assert.match(viewer,/audioMixingMode = "auto"; p.staysActiveInBackground = false; p.showNowPlayingNotification = false/);
 assert.match(viewer,/onPrevious=\{previous\?\(\)=>step\(-1,reel,activeSignal,selectionKey\):undefined\}/);
});
test("preload needs confirmed unmetered network, and swipe ignores horizontal, ambiguous and small movement",()=>{
 const wifi={type:"wifi",isConnected:true,isInternetReachable:true,details:{isConnectionExpensive:false}};
 assert.equal(canPreloadReel(wifi),true);
 for(const change of [{type:"cellular"},{details:null},{details:{isConnectionExpensive:true}},{isInternetReachable:null},{isConnected:false}])assert.equal(canPreloadReel({...wifi,...change}),false);
 assert.deepEqual([[0,-75,0],[4,80,0],[4,-35,-850],[80,25,950],[35,-32,-950],[4,-35,850],[1,NaN,900]].map(x=>reelVerticalStep(...x)),[1,-1,1,0,0,0,0]);
});

test("stale tap or readiness callback cannot unmute/prime a renewed or unavailable grant",()=>{
 const now=1_300_000,valid=new AbortController(),old=new AbortController();
 old.abort();
 assert.equal(canUseSelectedReel(true,valid.signal,"active",now+1,now+90001,now),true);
 for(const args of [
  [false,valid.signal,"active",now+1,now+90001,now],
  [true,undefined,"active",now+1,now+90001,now],
  [true,old.signal,"active",now+1,now+90001,now],
  [true,valid.signal,"inactive",now+1,now+90001,now],
  [true,valid.signal,"active",now,now+90001,now],
  [true,valid.signal,"active",Infinity,now+90001,now],
  [true,valid.signal,"active",now+1,now+90000,now],
  [true,valid.signal,"active",now+1,now+90001,NaN],
 ]) assert.equal(canUseSelectedReel(...args),false);
 const screen=readFileSync(new URL("../components/CuratedReels.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(screen,/applyReelPlayerAudio\(player,!muted\)/);
 assert.match(screen,/if\(actionAllowed\(\)\)setAudible/);
 assert.match(screen,/onReady\(reel.id,signal,value==="readyToPlay"\)/);
});

test("a delayed gesture cannot advance the wrong reel or its renewed grant",()=>{
 const reel=row("watching","host"),next=row("next","creator"),expired=row("expired","creator",now+60);
 const grant=new AbortController(),renewed=new AbortController();
 const scope={reel,key:{},deadline:now+1000,signal:grant.signal,next,hidden:[],excluded:[]};
 const move=(state=scope,delta=1,from=reel,signal=grant.signal,foreground="active",at=now)=>resolveAuthorizedReelStep(state,delta,from,signal,scope.key,foreground,at);
 assert.equal(move(),next);
 for(const resolved of [move(null),move({...scope,key:{}}),move(scope,-1),move(scope,2),move(scope,1,{...reel}),move(scope,1,reel,renewed.signal),move(scope,1,reel,grant.signal,"background"),move(scope,1,reel,grant.signal,"active",now+1000),move({...scope,next:expired}),move({...scope,hidden:["NEXT"]}),move({...scope,excluded:["CREATOR"]})])assert.equal(resolved,undefined);
 grant.abort();
 assert.equal(move(),undefined);
});
