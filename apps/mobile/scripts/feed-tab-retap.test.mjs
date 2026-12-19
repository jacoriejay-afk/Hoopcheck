import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {createFeedTabRetap,createFeedDockRetapBus} from "../src/native/feedTabRetap.ts";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");

test("retap pops only after the first tap and when the same scope reaches the top",()=>{
 const session=createFeedTabRetap();
 assert.equal(session.press("all",0),"top");
 assert.equal(session.press("all",0),"root");
 assert.equal(session.press("all",300),"top");
 assert.equal(session.press("all",100),"top");
 assert.equal(session.press("following",0),"top");
 session.clear();
 assert.equal(session.press("following",0),"top");
 assert.equal(session.press("following",NaN),"top");
 assert.equal(session.press("following",-5),"top");
 assert.equal(session.press("following",2),"root");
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

test("Feed retaps use a verified owner, measured offset and route pop, never data refresh",()=>{
 const feed=read("../app/feed.tsx"),dock=read("../components/TabBar.tsx");
 const action=feed.slice(feed.indexOf("  const [retap]=useState"),feed.indexOf("  const displayPosts"));
 assert.match(action,/canRetap=Platform.OS!=="web".*focused&&canRead&&blocksVerified&&!reels&&!linkedId/);
 assert.match(action,/viewer.current.uid!==uid\|\|viewer.current.scope!==scope\|\|!viewer.current.canRead\|\|!viewer.current.focused/);
 assert.match(action,/retap.press\(scope,list.getAbsoluteLastScrollOffset\(\)\)/);
 assert.match(action,/if\(router.canDismiss\(\)\)router.dismissAll\(\)/);
 assert.match(action,/list.scrollToOffset\(\{offset:0,animated:!reduced\}\)/);
 assert.doesNotMatch(action,/refreshFeed|fetch\(|load\(/);
 assert.match(feed,/const armLookahead=\(\)=>\{\s*stopEntry\(\);\s*retap.clear\(\);/);
 assert.match(dock,/features.canReadHoopFeed===true&&security.phase==="ready"&&security.owner===account.user.id&&feedDockRetap.emit\(account.user.id\)\)haptic\("tab"\)/);
 assert.doesNotMatch(read("../src/native/feedTabRetap.ts"),/AsyncStorage|fetch\(|setTimeout|setInterval/);
});
