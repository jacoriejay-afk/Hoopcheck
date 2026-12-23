import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createFeedCheckStore} from "../src/native/feedCheckStore.ts";
import {feedInlineVideoHeight} from "../src/native/feedPlaybackPolicy.ts";

test("one tap renders only its row, ignores old reads and confirms only one pulse",()=>{
  const store=createFeedCheckStore();
  store.seed("a",{count:4,mine:false},0);
  store.seed("b",{count:7,mine:true},0);
  const b=store.get("b");
  let aUpdates=0,bUpdates=0;
  const off=store.subscribe("a",()=>aUpdates++);
  store.subscribe("b",()=>bUpdates++);
  const attempt=store.start("a");
  assert.deepEqual(store.get("a"),{count:5,mine:true,pending:true,verified:true,pulse:0,notice:""});
  assert.equal(store.start("a"),undefined);
  store.seed("a",{count:4,mine:false},0);
  assert.equal(aUpdates,1);
  store.settle(attempt,{count:6,mine:true});
  store.seed("a",{count:4,mine:false},1);
  store.settle(attempt,{count:0,mine:false});
  assert.deepEqual(store.get("a"),{count:6,mine:true,pending:false,verified:true,pulse:1,notice:""});
  assert.equal(aUpdates,2);assert.equal(bUpdates,0);
  assert.equal(store.get("b"),b,"other row retains its original snapshot");
  off();
  const removal=store.start("a");
  assert.equal(store.get("a").count,5);
  store.settle(removal,{count:5,mine:false});
  assert.equal(aUpdates,2);
});

test("failure rolls back immediately but blocks blind retry until an authoritative read",()=>{
  const store=createFeedCheckStore();
  assert.equal(store.start("post"),undefined);
  store.seed("post",{count:0,mine:false},0);
  store.settle(store.start("post"),undefined,"Please refresh");
  let result=store.get("post");
  assert.equal(result.count,0);assert.equal(result.mine,false);assert.equal(result.notice,"Please refresh");
  store.clearNotice("post",result);
  assert.equal(store.start("post"),undefined);
  store.seed("post",{count:1,mine:true},store.revision()); // lost network acknowledgement, write actually committed
  result=store.get("post");
  assert.equal(result.mine,true);assert.equal(result.pulse,0);assert.ok(store.start("post"));
});

test("feed media reserves stable photo and Story sizes; active inline video may use bounded track dimensions",()=>{
  const src=readFileSync(new URL("../components/FeedMedia.tsx",import.meta.url),"utf8");
  assert.match(src,/video\|\|story\?\{height:frameHeight\}:immersive\?\{width:"100%",aspectRatio:4\/5,maxHeight:600,minHeight:120\}:\{width:"100%",aspectRatio:4\/3,maxHeight:260,minHeight:120\}/);
  assert.match(src,/onLayout=\{video&&inlineTimeline\?event=>/);
  assert.match(src,/const frameHeight=video&&inlineTimeline\?feedInlineVideoHeight\(measuredWidth,aspect,height,viewportHeight\):height/);
  assert.equal(feedInlineVideoHeight(0,9/16,293,844),293);assert.equal(feedInlineVideoHeight(390,undefined,293,844),293);assert.equal(feedInlineVideoHeight(390,9/16,293,844),693);
  assert.doesNotMatch(src,/setImageSize|setWidth/);
  assert.match(src,/contentFit="contain"/);
});

test("double tap adds only once without removing a confirmed Check or bypassing recovery",()=>{
  const store=createFeedCheckStore();
  assert.equal(store.start("a","add"),undefined);
  store.seed("a",{count:4,mine:false},0);
  const add=store.start("a","add");
  assert.ok(add);
  assert.equal(add.previous.mine,false);
  assert.equal(store.get("a").count,5);
  assert.equal(store.start("a","add"),undefined);
  assert.equal(store.start("a"),undefined);
  store.settle(add,{count:5,mine:true});
  assert.equal(store.get("a").pulse,1);
  assert.equal(store.start("a","add"),undefined);
  const remove=store.start("a");
  assert.ok(remove,"the explicit button can still remove a Check");
  store.settle(remove,undefined,"Read back first");
  assert.equal(store.start("a","add"),undefined);
});

test("double tap is a native shortcut for visible, writable, noninteractive post text",()=>{
  const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
  const gesture=readFileSync(new URL("../components/FeedDoubleTapCheck.tsx",import.meta.url),"utf8");
  assert.ok(feed.includes('bodyParts.every(part=>part.kind==="text")'));
  assert.ok(feed.includes('enabled={inView&&canWrite&&staticBody&&!reels}'));
  assert.ok(feed.includes('if(!uid||!canWrite||!current()||!viewer.current.focused)return'));
  assert.ok(gesture.includes('Platform.OS==="web"'));
  assert.ok(gesture.includes('.numberOfTaps(2)'));
  assert.ok(gesture.includes('submit(postId,"add")'));
  assert.ok(feed.includes('<ScopedFeedCheck'),"accessible Check button stays available");
});
