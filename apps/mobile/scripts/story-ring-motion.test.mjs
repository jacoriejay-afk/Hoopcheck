import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
const source=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("all visible native verified Stories can move regardless of read status or position",()=>{
 const rail=source("../components/HoopStoriesRail.tsx"),panel=source("../components/PhotoStories.tsx"),ring=source("../components/HoopStoryRing.tsx"),motion=source("../src/native/useStoryRingViewport.ts");
 for(const ui of [rail,panel]){
  assert.match(ui,/onViewableItemsChanged=\{ringViewport\.onViewableItemsChanged\}/);
  assert.match(ui,/animate=\{ringViewport\.animate\(row\.id\)\}/);
  assert.doesNotMatch(ui,/index<8/);
 }
 assert.match(rail,/HoopStoryRing animate=\{ownStory\?ringViewport\.animate\(ownStory\.id\):false\} selected=\{false\}/);
 assert.match(motion,/enabled&&active&&!reduced&&inRail\.has\(key\)/);
 assert.doesNotMatch(motion,/measureInWindow|setInterval|requestAnimationFrame/);
 assert.match(motion,/viewableItems\.filter\(item=>item\.isViewable\)/);
 assert.match(ring,/if\(animate&&!reduced\)/);
 assert.match(ring,/borderWidth:viewed\?2:3/);
 assert.match(ring,/borderColor:selected\?t.foreground[^\n]*borderTopColor:selected\?t.accent/);
});
test("web pauses when clipped, hidden, or reduced motion is set and retains viewed styling",()=>{
 const viewer=source("../../../components/HoopFeedPhotoStories.tsx"),css=source("../../../app/hoopcheck-motion.css");
 assert.match(viewer,/new IntersectionObserver/);
 assert.match(viewer,/String\(entry\.isIntersecting\)/);
 assert.match(viewer,/document\.visibilityState==="visible"/);
 assert.match(viewer,/data-viewed=\{seen\|\|undefined\}/);
 assert.match(css,/\.hc-social-story-ring::before[^\n]*animation-play-state:paused/);
 assert.match(css,/data-story-motion=on[^\n]*data-ring-visible=true[^\n]*animation-play-state:running/);
 assert.match(css,/prefers-reduced-motion:reduce[^\n]*\.hc-social-story-ring::before\{animation:none!important/);
});
