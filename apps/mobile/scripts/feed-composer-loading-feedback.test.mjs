import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {runInNewContext} from "node:vm";

const source=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
const expression=source.match(/const composingOnFeed = ([\s\S]*?);/)?.[1];
assert.ok(expression);
const scope="active-account-scope";
const status=(extra={})=>Boolean(runInNewContext(expression,{
  scope,focused:true,canRead:true,canWrite:true,postTarget:null,composerExpanded:false,
  immersive:false,focusedPost:false,reels:false,savedOnly:false,exploring:false,params:{},
  ...extra,
}));

test("only a present current-scope Feed or comment composer quiets loading",()=>{
  assert.equal(status(),false);
  assert.equal(status({composerExpanded:true}),true);
  assert.equal(status({postTarget:{scope,id:"fixture-post",mode:"text"}}),true);
  assert.equal(status({postTarget:{scope,id:"fixture-post",mode:"media"}}),true);
  assert.equal(status({postTarget:{scope:"other-account-scope",id:"fixture-post"}}),false);
  assert.equal(status({params:{compose:"1"}}),false);
});

test("blur, denied access and off-route inline compose do not cross owner or surface boundaries",()=>{
  for (const key of ["focused","canRead","canWrite"]) {
    for(const composer of [{composerExpanded:true},{postTarget:{scope}}]) {
      assert.equal(status({...composer,[key]:false}),false);
    }
  }
  for (const key of ["immersive","focusedPost","reels","savedOnly","exploring"])
    assert.equal(status({composerExpanded:true,[key]:true}),false);
});

test("Feed busy label is localized, accessible and noninteractive; other loading stays unchanged",()=>{
  assert.match(source,/const feedLoadingLabel = ft\("Loading…"\);/);
  assert.match(source,/const feedLoadingFeedback = composingOnFeed\s*\? <View accessible accessibilityRole="progressbar" accessibilityState=\{\{busy:true\}\} accessibilityLabel=\{feedLoadingLabel\} accessibilityLiveRegion="polite" pointerEvents="none"/);
  assert.match(source,/: <ContentLoadingPlaceholder variant="feed" label=\{feedLoadingLabel\} \/>;/);
  assert.equal([...source.matchAll(/\{feedLoadingFeedback\}/g)].length,2);
  assert.match(source,/if \(accountLoading\) return [^\n]+label=\{social\("feedChecking"\)\}/);
});

test("privacy cover, block filtering, error and empty state still use existing policies",()=>{
  assert.match(source,/const preserveCoveredTimeline = [^\n]*!blocksVerified && blockedCreators.owner===uid[^\n]*rows.scope===scope/);
  assert.match(source,/const visibleTimelineRows = preserveCoveredTimeline \? rows.posts.filter\([^\n]*!blockedCreators.ids.includes\(post.author_id\)/);
  assert.match(source,/opacity:preserveCoveredTimeline\?0:1\}\} pointerEvents=\{preserveCoveredTimeline\?"none":"auto"\} accessibilityElementsHidden=\{preserveCoveredTimeline\} importantForAccessibility=\{preserveCoveredTimeline\?"no-hide-descendants":"auto"\}/);
  assert.match(source,/\{preserveCoveredTimeline&&focused\?<View style=\{StyleSheet.absoluteFill\} pointerEvents="none">\{feedLoadingFeedback\}<\/View>:null\}/);
  assert.match(source,/emptyState==="loading" \? <View[^>]+>\{feedLoadingFeedback\}<\/View> : <View testID=/);
  for (const label of ["HoopFeed couldn’t load","Privacy check incomplete","No posts yet"])assert.ok(source.includes(label));
});
