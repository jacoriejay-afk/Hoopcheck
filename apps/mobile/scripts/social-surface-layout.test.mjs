import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {reelVideoHeight,socialSurfaceLayout} from "../src/native/socialSurfaceLayout.ts";
const read=file=>readFileSync(new URL(file,import.meta.url),"utf8");

test("compact/large-text viewports wrap tabs and stack labels; attachment tools are vertically capped",()=>{
 assert.deepEqual(socialSurfaceLayout(390,844,1),{wrapTabs:false,stackActions:false,compactThread:false,toolsMaxHeight:220});
 for(const value of [socialSurfaceLayout(320,568,1),socialSurfaceLayout(430,932,1.75)]){
  assert.equal(value.wrapTabs,true);assert.equal(value.stackActions,true);assert.equal(value.compactThread,true);
 }
 assert.equal(socialSurfaceLayout(320,430,1).toolsMaxHeight,120);
 assert.equal(socialSurfaceLayout(430,200,1.75).toolsMaxHeight,96);
 assert.ok(Number.isFinite(socialSurfaceLayout(NaN,NaN,NaN).toolsMaxHeight));
});
test("Feed tabs scroll in one row, Groups tabs wrap, and overlays/forms keep keyboard-safe scroll behavior",()=>{
 const feed=read("../app/feed.tsx"),groups=read("../components/HoopGroupsChannels.tsx"),share=read("../components/FeedSharePanel.tsx");
 assert.match(feed,/<ScrollView horizontal showsHorizontalScrollIndicator=\{false\} keyboardShouldPersistTaps="handled" style=\{\{flexGrow:0,backgroundColor:floatingReadingHeader\?theme.background:undefined\}\} contentContainerStyle=\{\{flexGrow:1\}\}><View accessibilityRole="tablist"/);
 // All five tabs stay reachable even on narrow screens and while the Reel player is disabled.
 assert.match(feed,/\["all","following","explore","saved","reels"\] as const\)\.map/);
 assert.match(feed,/flexGrow:1,flexShrink:0,minWidth:58,minHeight:44/);
 assert.match(feed,/maxHeight:"80%",flexShrink:1/);
 assert.match(feed,/keyboardShouldPersistTaps="handled" keyboardDismissMode=/);
 assert.match(share,/type\("name",ct\("sharePost"\)\),flex:1,minWidth:0/);
 // Icon-only send actions retain accessible names and fixed touch targets;
 // long translated names wrap independently of the send control.
 assert.match(share,/accessibilityLabel=\{\(row\.display_name\|\|"HoopCheck"\)\+" · "\+ct\(sent\.includes\(row\.target_id\)\?"sent":"send"\)\}/);
 assert.match(share,/flex:1,minWidth:0,fontSize:16,fontWeight:"600"\}\} numberOfLines=\{2\}/);
 assert.match(share,/width:44,height:44,borderRadius:14/);
 assert.match(share,/sent\.includes\(row\.target_id\)\?"checkmark":"paper-plane-outline"/);
 assert.match(groups,/hoopgroups-keyboard-frame/);
 assert.match(groups,/flexBasis:wrapTabs\?"46%":0/);
 assert.match(groups,/selected&&member&&channel&&\(!offline/);
});
test("HoopCam and HoopReels keep large text readable without changing media authorization",()=>{
 const camera=read("../components/PrivateVideoCapture.tsx"),reels=read("../components/CuratedReels.tsx");
 assert.match(camera,/automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled"/);
 assert.match(camera,/flexDirection:stackActions\?"column":"row"/);
 assert.match(camera,/privateCaptureAllowed\(purpose,account\.user\.accountType,Platform\.OS,nativeCameraEnabled,undefined,account\.hasPaidMembership===true\)/);
 assert.match(reels,/writingDirection:nativeDirection\(language\)/);
 assert.match(reels,/bottom:Math\.max\(16,insets\.bottom\+8\)/);
 assert.match(reels,/numberOfLines=\{3\}/);
 assert.match(reels,/useCaching: false/);
 assert.match(reels,/canUseSelectedReel\(selected,\s*signal,\s*AppState\.currentState,\s*authorizationDeadline,\s*reel\.source\.expiresAt,\s*now\)/);
});
test("HoopChat tools scroll independently and private composer remains outside the transcript, behind existing group verification",()=>{
 const dm=read("../app/messages.tsx"),group=read("../components/chat/PrivateGroupChat.tsx");
 assert.match(dm,/testID="hoopchat-attachment-menu"><ScrollView style=\{\{maxHeight:toolsMaxHeight/);
 assert.match(dm,/ref=\{composerRef\} keyboardAppearance=/);
 assert.match(group,/group&&thread\?<View testID="private-group-pinned-composer"/);
 assert.ok(group.indexOf("/>\n {group&&thread?<View testID=")>0);
 assert.match(group,/multiline style=\{\{minHeight:48,maxHeight:104/);
 assert.match(group,/owner,focused&&foreground&&!offline,randomUUID/);
});

test("short HoopCam capture uses a horizontal rail without changing the permission or capture actions",()=>{
 const camera=read("../components/HoopCheckCamera.native.tsx");
 assert.match(camera,/shortViewport=height<560/);
 assert.match(camera,/shutterSize=shortViewport\?68:84/);
 assert.match(camera,/flexDirection:shortViewport\?"row":"column"/);
 assert.match(camera,/!permission\?\.granted \? <SafeAreaView style=\{\{flex:1\}\}><ScrollView/);
 assert.match(camera,/if\(recordingLease.current\)\{stop\(\);return;\}[^\n]+if\(combined\|\|mode==="picture"\)photo\(\);else void startVideo\(\);/);
 assert.match(camera,/onLongPress=\{!photoOnly\?[\s\S]*if\(combined\)startCombinedVideo\(\);else if\(mode==="video"\)void startVideo\(true\)/);
});

test("Reel player fills the viewport and Android uses a composited texture",()=>{
 const source=read("../components/CuratedReels.tsx");
 assert.equal(reelVideoHeight(640,1),486);
 assert.equal(reelVideoHeight(250,1.8),120);
 assert.equal(reelVideoHeight(160,2),80);
 assert.equal(reelVideoHeight(1500,1),720);
 assert.ok(Number.isFinite(reelVideoHeight(NaN,NaN)));
 assert.match(source,/style=\{StyleSheet\.absoluteFill\} contentFit="contain"/);
 assert.match(source,/surfaceType=\{Platform.OS==="android"\?"textureView":undefined\}/);
});
test("scrollable Feed access and Reel fallback retain their recovery controls in short viewports",()=>{
 const source=read("../app/feed.tsx");
 assert.match(source,/<ScrollView contentContainerStyle=\{\{paddingBottom:Platform.OS==="ios"\?140:100\}\}><View testID="feed-access-court"/);
 assert.match(source,/<ScrollView testID="hoopreels-provider-hold"/);
 assert.match(source,/flexDirection:socialLayout.stackActions\?"column":"row"/);
});
test("pinned chat controls yield to the software keyboard before opening competing panels",()=>{
 const source=read("../app/messages.tsx");
 assert.match(source,/Keyboard.dismiss\(\);setSettingsScope\(""\);setToolsScope\(""\);setAppearancePanel/);
 assert.match(source,/if\(!toolsOpen\)Keyboard.dismiss\(\);setToolsScope/);
});

test("invalid HoopGroups route can scroll to a properly sized recovery button",()=>{
 const source=read("../app/hoopgroups.tsx");
 assert.match(source,/if\(invalidDetail\)return <SafeAreaView[\s\S]*?<ScrollView/);
 assert.match(source,/<Button secondary onPress=\{\(\)=>router.replace\("\/hoopgroups"\)\}>/);
});
