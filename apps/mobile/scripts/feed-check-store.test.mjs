import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createFeedCheckStore} from "../src/native/feedCheckStore.ts";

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

test("feed media reserves its size before authorization or decoded dimensions",()=>{
  const src=readFileSync(new URL("../components/FeedMedia.tsx",import.meta.url),"utf8");
  assert.match(src,/video\|\|story\?\{height\}:immersive\?\{width:"100%",aspectRatio:4\/5,maxHeight:600,minHeight:120\}:\{width:"100%",aspectRatio:4\/3,maxHeight:260,minHeight:120\}/);
  assert.doesNotMatch(src,/setImageSize|setWidth|onLayout/);
  assert.match(src,/contentFit="contain"/);
});
