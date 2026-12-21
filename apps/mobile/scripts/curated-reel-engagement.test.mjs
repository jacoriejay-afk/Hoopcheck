import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");

test("Reel comments present the exact signed Feed discussion inside the existing player",()=>{
 const actions=read("../components/CuratedReelEngagement.tsx"),feed=read("../app/feed.tsx"),viewer=read("../components/CuratedReels.tsx");
 assert.match(viewer,/<CuratedReelEngagement key=\{JSON\.stringify\(\[owner,reel\.id,deadline,canWrite\]\)\}/);
 assert.match(actions,/readSharedFeedPost\(supabase,owner,postId,new Date\(\),controller\.signal\)/);
 assert.match(actions,/post\.author_id!==authorId\|\|post\.expires_at!==null\|\|post\.post_kind==="story"/);
 assert.match(actions,/onOpenComments\(post\)/);
 assert.doesNotMatch(actions,/router\.push|router\.replace/);
 assert.match(viewer,/onOpenComments\(post,\{owner,postId:reel\.id,authorId:reel\.authorId,signal:activeSignal,current\}\)/);
 assert.match(viewer,/<GestureHandlerRootView[^>]*><BottomSheetModalProvider>\{content\}\<\/BottomSheetModalProvider>/);
 assert.match(viewer,/renderComments\(reel\.id\)/);
 assert.match(viewer,/onRequestClose=\{\(\)=>\{if\(!reel\|\|!onRequestCommentBack\(reel\.id\)\)onBack\(\);\}\}/);
 assert.match(viewer,/muted=\{audible!==item\.id\}/);
 assert.match(feed,/renderComments=\{id=>commentPanel\?\.grant\?\.postId===id\?<>{commentThread}{deleteConfirmation}/);
 assert.match(feed,/\{!reels\?commentThread:null\}/);
 assert.match(feed,/\{!reels\?deleteConfirmation:null\}/);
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

test("selected Reel comments fail closed across grant loss, token acquisition and late receipts",()=>{
 const viewer=read("../components/CuratedReels.tsx"),feed=read("../app/feed.tsx");
 const actions=read("../src/native/commentActions.ts"),client=read("../src/native/feedClient.ts");
 for(const check of [
  "live.key===selectionKey", "live.reel.id===reel.id", "live.signal===activeSignal",
  "!live.hidden.includes(reel.id)", "!live.excluded.includes(reel.authorId)", "&&actionAllowed()"
 ])assert.ok(viewer.includes(check),check);
 assert.match(feed,/grant\.owner===uid&&grant\.postId===postId&&curatedGrantRef\.current===grant&&grant\.current\(\)/);
 assert.match(feed,/commentRequests\.current\.get\(postId\) === requestId[^\n]+selected\(\)/);
 assert.match(feed,/delete values\[post\.id\]/);
 assert.match(feed,/grant\.signal\.addEventListener\("abort",retire,\{once:true\}\)/);
 assert.match(feed,/readSharedFeedPost\(supabase,owner,reelGrant\.postId,new Date\(\),reelGrant\.signal\)/);
 assert.match(feed,/readerCurrent\(\)\?firstPartyTextFormFetch\(url,init\):Promise\.reject/);
 assert.match(feed,/enabled=\{!reels&&commentAttachmentsEnabled/);
 assert.match(actions,/await client\.auth\.getSession\(\), current=before\.data\.session;[^]*?currentGrant\?\.\(\)===false/);
 assert.match(client,/if\(currentGrant\?\.\(\)===false\)throw Error\("Discussion unavailable"\);\s*const result = await client\.from\("feed_post_comments"\)\.delete/);
});
