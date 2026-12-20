import {readFileSync} from "node:fs";
import assert from "node:assert/strict";
import {test} from "node:test";
import {observeFeedEnd,mayShowFeedEnd} from "../src/native/feedEndNotice.ts";

const src=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");

test("empty, old account, partially read, paging and stale rows do not claim the feed was read",()=>{
  const visible={scope:"owner:all",ids:new Set(["first"])};
  assert.equal(observeFeedEnd(null,"owner:all",undefined,visible),null);
  assert.equal(observeFeedEnd(null,"other:all","first",visible),null);
  assert.equal(observeFeedEnd(null,"owner:all","last",visible),null);
  const observed=observeFeedEnd(null,"owner:all","first",visible);
  assert.equal(mayShowFeedEnd(observed,"owner:all","first",true),true);
  assert.equal(mayShowFeedEnd(observed,"owner:all",undefined,true),false);
  assert.equal(mayShowFeedEnd(observed,"owner:all","last",true),false);
  assert.equal(mayShowFeedEnd(observed,"owner:following","first",true),false);
  assert.equal(mayShowFeedEnd(observed,"owner:all","first",false),false);
});

test("the native list renders an actual empty state and keeps both notices out of the post overlay",()=>{
  assert.match(src,/emptyState==="following"\?"No following posts yet":"No posts yet"/);
  assert.match(src,/const feedEndEligible=canShowFeedNotices&&!newPosts&&!next&&!loading&&!refreshing&&!loadError&&rows\.scope===scope/);
  assert.match(src,/const noticeDockClearance=.+mainDockScrollClearance\+16/);
  assert.match(src,/ListFooterComponent=[\s\S]*?caughtUp \? <View testID="feed-caught-up"/);
  const dockNotice=src.slice(src.indexOf("newPosts&&canShowFeedNotices"),src.indexOf('testID="feed-new-posts"'));
  assert.match(dockNotice,/flexShrink:0[\s\S]*paddingBottom:noticeDockClearance/);
  assert.doesNotMatch(dockNotice,/position:"absolute"/);
});

test("ordinary timeline cards do not render secondary tools; the scoped options sheet preserves capabilities",()=>{
  const post=src.slice(src.indexOf("renderItem={({ item: post, target })"),src.indexOf("ListFooterComponent="));
  assert.match(post,/ProfileAvatar[\s\S]*post\.body[\s\S]*feed-social-actions/);
  assert.doesNotMatch(post,/Add to collection|Co-authors|Tag accounts|<FeedReport|>Message<|>Follow</);
  const options=src.slice(src.indexOf("open={Boolean(menuPost)}"),src.indexOf("{commentThread}"));
  assert.match(options,/Co-authors/);
  assert.match(options,/Add to collection/);
  assert.match(options,/<FeedReport key=/);
  assert.match(options,/blockAccount\(menuPost\.author_id\)/);
  assert.match(src,/const menuPost=uid&&focused&&canRead&&blocksVerified/);
});
