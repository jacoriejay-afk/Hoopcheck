import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { storyProgress, storySwipe } from "../lib/web-story-viewer.mjs";
test("horizontal and downward gestures require a deliberate directional swipe",()=>{
  for(const [x,y,result] of [[-80,8,"next"],[80,8,"previous"],[12,82,"close"],[5,12,null],[65,65,null],[5,-120,null],[NaN,70,null]])
    assert.equal(storySwipe(x,y),result);
});
test("segment progress is bounded and invalid metadata cannot advance it",()=>{
  for(const [elapsed,duration,result] of [[-1,5000,0],[1000,5000,.2],[6000,5000,1],[1,0,0],[1,Infinity,0],[NaN,5000,0]])
    assert.equal(storyProgress(elapsed,duration),result);
});
test("web viewer stays behind the existing account, expiry and protected-media entry points",()=>{
  const src=name=>readFileSync(new URL("../components/"+name+".tsx",import.meta.url),"utf8");
  const panel=src("HoopFeedPhotoStories"), viewer=src("HoopFeedStoryViewer"), media=src("HoopFeedPrivateMedia");
  assert.match(panel,/userId !== uid/);
  assert.match(panel,/readPhotoStories\(supabase,uid,controller.signal,before,new Date\(\),community,reviewedPublicationEnabled\)/);
  assert.match(panel,/const visible=rows.filter\(row=>storyVisible\(row,now\)\)/);
  assert.match(viewer,/Date.parse\(current.expires_at\)-Date.now\(\)/);
  assert.match(viewer,/HoopFeedPrivateMedia postId={current.id}/);
  assert.match(media,/fetch\("\/api\/hoopfeed\/media"/);
});
