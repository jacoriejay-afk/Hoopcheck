import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {createFeedTabRetap,createFeedDockRetapBus} from "../src/native/feedTabRetap.ts";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");

test("first tap goes to top instantly; the second tap consumes the pair",()=>{
 const session=createFeedTabRetap();
 assert.equal(session.press("all",100),"top");
 assert.equal(session.press("all",300),"refresh");
 assert.equal(session.press("all",380),"top");
 assert.equal(session.press("all",820),"refresh");
 assert.equal(session.press("all",900),"top");
 assert.equal(session.press("all",1341),"top");
 assert.equal(session.press("following",1400),"top");
 session.clear();
 assert.equal(session.press("following",1450),"top");
});

test("dock events stay with the exact registered owner and focused consumer",()=>{
 const b=createFeedDockRetapBus(),seen=[];
 const a=b.register("first",()=>{seen.push("first-unfocused");return false;});
 const stop=b.register("first",()=>{seen.push("first-focused");return true;});
 const second=b.register("second",()=>{seen.push("second");return true;});
 assert.equal(b.emit("first"),true);
 assert.deepEqual(seen,["first-unfocused","first-focused"]);
 a();stop();assert.equal(b.emit("first"),false);
 assert.equal(b.emit("second"),true);second();assert.equal(b.emit("second"),false);
});

test("native retaps never change the route, bypass membership or refresh offline",()=>{
 const feed=read("../app/feed.tsx"),dock=read("../components/TabBar.tsx");
 assert.match(feed,/canRetap=Platform.OS!=="web".*focused&&canRead&&blocksVerified&&!reels/);
 assert.match(feed,/viewer.current.scope!==scope\|\|!viewer.current.canRead\|\|!viewer.current.focused/);
 assert.match(feed,/if\(!offline\)void refreshFeed\(true\)/);
 assert.match(feed,/list.scrollToOffset\(\{offset:0,animated:!reduced\}\)/);
 assert.match(dock,/features.canReadHoopFeed===true&&security.phase==="ready"&&security.owner===account.user.id\)feedDockRetap.emit\(account.user.id\)/);
 assert.doesNotMatch(read("../src/native/feedTabRetap.ts"),/AsyncStorage|fetch\(|setTimeout|setInterval/);
});
