import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";

const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const feed=read("../app/feed.tsx");
const loading=read("../components/FeedPendingSurface.tsx");
const profile=read("../app/account.tsx");

test("Feed keeps real authorized rows and uses honest progress under a composer",()=>{
  assert.match(feed,/const composingOnFeed=postTargetOpen\|\|composerExpanded\|\|params\.compose==="1"/);
  assert.equal([...feed.matchAll(/statusOnly=\{composingOnFeed\}/g)].length,2);
  assert.match(feed,/ListEmptyComponent=\{emptyState==="loading" \?/);
  assert.match(feed,/data=\{visibleTimelineRows\}/);
  assert.match(feed,/opacity:preserveCoveredTimeline\?0:1.*accessibilityElementsHidden=\{preserveCoveredTimeline\}/);
  assert.match(loading,/if\(!statusOnly&&stage==="skeleton"\)return <ContentLoadingPlaceholder/);
});

test("An active loading placeholder has a delayed start and finite end",()=>{
  assert.match(loading,/if\(!statusOnly&&stage==="waiting"\)return null/);
  assert.match(loading,/setTimeout\(\(\)=>setStage\("skeleton"\),motion\.skeletonDelay\)/);
  assert.match(loading,/const PROGRESS_AT = 2000/);
  assert.match(loading,/setTimeout\(\(\)=>setStage\("progress"\),PROGRESS_AT\)/);
  assert.match(loading,/clearTimeout\(skeleton\);clearTimeout\(progress\)/);
  assert.match(loading,/\},\[enabled\]\)/);
});

test("Feed error beats scope loading and retains an explicit recovery",()=>{
  assert.match(feed,/const loadError=failedLoadScope===scope/);
  assert.match(feed,/const emptyState=.*loadError\?"error":rows\.scope!==scope\|\|loading\|\|!blocksVerified\?"loading"/);
  assert.match(feed,/emptyState==="error"\|\|emptyState==="safety"\?<Button secondary onPress=\{\(\)=>void refreshFeed\(\)\}/);
});

test("Profile only shows a verified stat module and keeps contextual Story creation",()=>{
  assert.match(profile,/stats\.canRead===Boolean\(account\.features\.canReadHoopFeed\)&&\[stats\.posts,stats\.followers,stats\.people,stats\.reviews\]\.some\(value=>value!==null\)/);
  assert.match(profile,/if\(item\.value===null\)return null;/);
  assert.doesNotMatch(profile,/Account activity unavailable|title="HoopCam" onPress/);
  assert.match(profile,/testID="profile-create-story"[^\n]*accessibilityLabel="Create a Story"/);
  assert.match(profile,/testID="profile-creator-studio-entrance"/);
});
