import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { hoopCamDockState } from "../src/native/hoopCamDockState.ts";

const ready={owner:"a",lastReadyOwner:"a",securityPhase:"ready",checking:false,offline:false,ready:true};

test("a same-owner page recheck retains the orange highlight and announces busy",()=>{
 assert.deepEqual(hoopCamDockState(ready),{accent:true,busy:false});
 assert.deepEqual(hoopCamDockState({...ready,checking:true,ready:false}),{accent:true,busy:true});
 assert.deepEqual(hoopCamDockState({...ready,securityPhase:"loading",ready:false}),{accent:true,busy:true});
 assert.deepEqual(hoopCamDockState({...ready,ready:false}),{accent:false,busy:false});
});

test("cold start, a different user, offline and blocked sessions never inherit the highlight",()=>{
 for(const change of [{owner:"b",checking:true},{lastReadyOwner:null,checking:true},{offline:true,checking:true},{owner:null},{securityPhase:"challenge"},{securityPhase:"error"}]){
  assert.equal(hoopCamDockState({...ready,ready:false,...change}).accent,false);
 }
});

test("appearance never grants camera access or prompts an upgrade mid-check",()=>{
 const read=(rel)=>readFileSync(new URL(rel,import.meta.url),"utf8");
 const nav=read("../components/TabBar.tsx"),screen=read("../components/PrivateVideoCapture.tsx"),account=read("../src/native/useNativeAccount.ts");
 assert.match(nav,/cameraUpgrade=!cameraStatus\.busy/);
 assert.match(nav,/cameraAccent\?cameraFill/);
 assert.match(nav,/busy:cameraBusy/);
 assert.match(nav,/router\.navigate\(\{pathname:mainDockRoutes\.camera,params:\{capture:"1"\}\}\)/);
 assert.match(account,/keepVerifiedAccount = requestIdentity !== null && quietOwner\.current === requestIdentity\.owner/);
 assert.match(account,/if \(!keepVerifiedAccount\) \{\s*setAccount\(null\);\s*setLoading\(true\);/);
 assert.match(account,/security\.phase === "ready" && account\?\.user\.id === security\.owner/);
 assert.match(screen,/grant=!checking&&!offline&&eligibleAccount/);
 assert.match(screen,/accessVerified&&open!==null\?<HoopCheckCamera/);
 assert.match(screen,/await verifyHoopCamEntry/);
});

test("the dock is the HoopCam door and interrupted launch remains pending",()=>{
 const read=rel=>readFileSync(new URL(rel,import.meta.url),"utf8");
 const feed=read("../app/feed.tsx"),route=read("../app/account/highlight-camera.tsx"),screen=read("../components/PrivateVideoCapture.tsx");
 // One-door rule: the tab-bar centre button is the HoopCam entry; the feed
 // header carries no duplicate camera door (story creation stays contextual).
 assert.doesNotMatch(feed,/testID="feed-hoopcam"/);
 assert.match(route,/<PrivateVideoCapture purpose="highlight" direct reelDraft=.*fromFeed=.*uploadOnly=\{uploadOnly\}/);
 assert.match(screen,/if\(!direct\|\|uploadOnly\|\|directReady\|\|!accessVerified\|\|!routeFocused\|\|!foreground/);
 assert.match(screen,/await verifyHoopCamEntry\(supabase,owner,\(\)=>current\(epoch\),undefined,controller\.signal\);\s*if\(!current\(epoch\)\)return "interrupted"/);
 assert.match(screen,/outcome!=="interrupted"\)setDirectReady\(true\)/);
});

test("direct HoopCam never renders the standalone options screen",()=>{
 const screen=readFileSync(new URL("../components/PrivateVideoCapture.tsx",import.meta.url),"utf8");
 const direct=screen.slice(screen.indexOf("if(direct)return <View"),screen.indexOf("return <ScrollView automaticallyAdjustKeyboardInsets",screen.indexOf("if(direct)return <View")));
 assert.match(direct,/\{cameraModal\}/);
 assert.match(direct,/message\?<View/);
 assert.doesNotMatch(direct,/draftAction|photoDraftAction|fromGallery|videoFromGallery/);
 // No spinner state on the camera route: while entry verification runs, the
 // only placeholder is the themed background with the real HoopCheck mark.
 assert.doesNotMatch(screen,/ActivityIndicator/);
 assert.match(direct,/busy\|\|!directReady\?<View accessible={false} importantForAccessibility="no-hide-descendants" pointerEvents="none"[^>]*><BrandMark size=\{44\}\/><\/View>/);
 assert.match(screen,/onOpenDrafts=\{direct\?reelDraft\?leaveCapture:openDrafts:undefined\}/);
 assert.match(screen,/if\(direct&&!privatePhoto.current&&!draft.current\)leaveCapture\(\)/);
});

test("cancelled Reel capture keeps the Studio fallback and stays video only",()=>{
 const screen=readFileSync(new URL("../components/PrivateVideoCapture.tsx",import.meta.url),"utf8");
 assert.match(screen,/leaveCapture=\(\)=>\{focused\.current=false;setRouteFocused\(false\);interrupt\(\);if\(router\.canGoBack\(\)\)router\.back\(\);else router\.replace\(reelDraft\|\|resumePhotoDraft\?"\/account\/creator-studio":/);
 assert.match(screen,/<HoopCheckCamera key=\{open\} hintOwner=\{owner\} videoOnly=\{reelDraft\}/);
});
