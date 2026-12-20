import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");

test("Reel comments open an exact protected Feed discussion and not a Reel catalog or guessed URL",()=>{
 const actions=read("../components/CuratedReelEngagement.tsx"),feed=read("../app/feed.tsx"),viewer=read("../components/CuratedReels.tsx");
 assert.match(viewer,/<CuratedReelEngagement key=\{JSON\.stringify\(\[owner,reel\.id,deadline,canWrite\]\)\}/);
 assert.match(actions,/readSharedFeedPost\(supabase,owner,postId,new Date\(\),controller\.signal\)/);
 assert.match(actions,/post\.author_id!==authorId\|\|post\.expires_at!==null\|\|post\.post_kind==="story"/);
 assert.match(actions,/router\.push\(\{pathname:"\/feed",params:\{post:postId,focus:"1",comments:"1"\}\}\)/);
 assert.match(feed,/params\.comments !== "1" \|\| !linkedId \|\| reels \|\| !blocksVerified/);
 assert.match(feed,/setCommentPanel\(\{scope,postId:linkedId\}\)/);
 assert.doesNotMatch(actions,/source\.uri|openURL/);
});
test("Reel Checks use exact reads and owner-bound writes with real grant and foreground guards",()=>{
 const actions=read("../components/CuratedReelEngagement.tsx"),client=read("../src/native/feedClient.ts");
 assert.match(actions,/!signal\.aborted&&!controller\.signal\.aborted/);
 assert.match(actions,/AppState\.currentState==="active"&&Date\.now\(\)<expiresAt/);
 assert.match(actions,/id!==postId\|\|!canWrite\|\|!controller\|\|!active\(controller\)/);
 assert.match(actions,/readFeedChecks\(supabase,\[postId\],owner,controller\.signal\)/);
 assert.match(actions,/toggleFeedCheck\(supabase,owner,postId,attempt\.previous\.mine,controller\.signal\)/);
 assert.match(client,/\.delete\(\)\.eq\("post_id", postId\)\.eq\("user_id", userId\)/);
 assert.match(client,/cancel\?\.addEventListener\("abort",abort,\{once:true\}\)/);
 assert.match(actions,/Read, never compensate/);
});

test("double tap adds a Check without undoing an existing Check; bookmarks stay owner-bound",()=>{
 const actions=read("../components/CuratedReelEngagement.tsx"),viewer=read("../components/CuratedReels.tsx");
 assert.match(actions,/if\(!state\?\.verified\|\|\(onlyAdd&&state\.mine\)\)return/);
 assert.match(actions,/submit\(postId,true\)/);
 assert.match(actions,/session\.data\.session\?\.user\.id!==owner/);
 assert.match(actions,/feedAction\(origin,session\.data\.session\.access_token,"bookmark",postId,!saved/);
 assert.match(actions,/firstPartyTextFormFetch\(url,\{\.\.\.options,signal:controller\.signal\}\)/);
 for(const icon of ["chatbubble-outline","arrow-redo-outline","bookmark-outline"])assert.ok(actions.includes(icon));
 for(const callback of ["onReport(reel.id)","onHide(reel.id)","onBlock(reel.authorId)"])assert.ok(viewer.includes(callback));
 assert.doesNotMatch(viewer,/upload access|processing (?:is|paused)|Reels workspace/i);
});
