import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {formatNativeFeedPostAge,formatNativeRelativeTime} from "../src/native/languageFormat.ts";
const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
const reelsRoute=readFileSync(new URL("../app/reels.tsx",import.meta.url),"utf8");
const policy=readFileSync(new URL("../src/native/useFeedPolicyFocus.ts",import.meta.url),"utf8");

test("native Posts/Following read edge to edge by default with genuine route back and no renamed scope",()=>{
 assert.match(feed,/timelineFullScreen=Platform.OS!=="web"&&canRead&&!reels&&!linkedId/);
 assert.match(feed,/timelineFullScreen\?<FeedReadingHeader[\s\S]{0,220}if\(router\.canGoBack\(\)\)router\.back\(\);else router\.replace\("\/dashboard"\);/);
 assert.match(feed,/\{reels && Platform.OS!=="web" \? null : focusedPost \|\| immersive \?[\s\S]{0,1600}timelineFullScreen\?<FeedReadingHeader/);
 assert.match(feed,/key=\{scope\}[\s\S]{0,250}data=\{visibleTimelineRows\} extraData=\{now\}/);
 assert.match(feed,/params:\{post:menuPost.id,focus:"1"\}/);
 assert.match(feed,/marginHorizontal:edgeToEdge\?-8:-14/);
});
test("only true route/background loss invalidates the block proof; strict focus still gates media and comment actions",()=>{
 assert.match(policy,/state==="background"&&!backgrounded[\s\S]*invalidate\(\)/);
 assert.match(policy,/return\(\)=>\{setRouteFocused\(false\);invalidate\(\);\}/);
 assert.doesNotMatch(policy,/state==="inactive"/);
 assert.match(feed,/\[uid, canRead, policyFocused, blocksVersion\]/);
 assert.match(feed,/blocksVerified = focused && blockedCreators.owner === uid && blockedCreators.ready && !blockedCreators.failed && blockedCreators.version===blocksVersion/);
 assert.match(feed,/inView=cell&&focused&&blocksVerified/);
 assert.match(feed,/const visibleTimelineRows = preserveCoveredTimeline/);
});
test("Feed clock shows relative ages (including older than a week) and advances with time",()=>{
 const now=Date.UTC(2026,11,17,12),stamp=hours=>new Date(now-hours*3600000).toISOString();
 assert.equal(formatNativeFeedPostAge("en",stamp(.02),now),"1 minute ago");
 assert.equal(formatNativeFeedPostAge("en",stamp(3),now),"3 hours ago");
 assert.equal(formatNativeFeedPostAge("en",stamp(3),now+3600000),"4 hours ago");
 assert.equal(formatNativeFeedPostAge("en",stamp(192),now),"1 week ago");
 assert.notEqual(formatNativeRelativeTime("en",stamp(192),now),"1 week ago");
 assert.equal(formatNativeFeedPostAge("en","broken",now),"");
 assert.doesNotMatch(formatNativeFeedPostAge("ar",stamp(3),now),/hours?/);
});

test("unavailable Reel links keep signed-in native chrome without opening the player",()=>{
 const hold=reelsRoute.slice(reelsRoute.indexOf("function ReelsUnavailable()"));
 assert.match(hold,/Platform\.OS!=="web"\?<NativePageHeader title="HoopReels" onBack=\{goBack\}/);
 assert.match(hold,/testID="hoopreels-rollout-hold"/);
 assert.doesNotMatch(hold,/<FeedScreen|<CuratedReels/);
});
