import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {stripTypeScriptTypes} from "node:module";
import {rememberConfirmedFeedDeletion,withoutConfirmedFeedDeletions} from "../src/native/feedDeletionFence.ts";

const owner="player",other="other",post={id:"deleted"},survivor={id:"surviving"};
test("late first page, pagination and saved snapshots cannot resurrect a confirmed deletion",()=>{
 const initial=new Map(),before=[post,survivor];
 const next=rememberConfirmedFeedDeletion(initial,owner,post.id);
 for(const late of [[post,survivor],[survivor,post],[post]]){
  assert.deepEqual(withoutConfirmedFeedDeletions(late,next,owner),late.filter(row=>row!==post));
 }
 assert.equal(withoutConfirmedFeedDeletions(before,initial,owner),before);
 assert.equal(withoutConfirmedFeedDeletions(before,next,other),before);
 assert.equal(withoutConfirmedFeedDeletions(before,next,undefined),before);
 assert.equal(rememberConfirmedFeedDeletion(next,owner,post.id),next);
 const intact=[survivor];
 assert.equal(withoutConfirmedFeedDeletions(intact,next,owner),intact);
});

const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
const source=feed.slice(feed.indexOf("  async function commitDeletion()"),feed.indexOf("  function openTopic("));
test("a confirmed delete registers even when focus or the tab changed while waiting",async()=>{
 for(const leave of ["scope","focus","owner"]){
  let confirmed=new Map();
  const viewer={current:{uid:owner,scope:"all",canRead:true,focused:true}};
  const remove=runInNewContext(stripTypeScriptTypes(source)+"\ncommitDeletion",{
   viewer,uid:owner,scope:"all",deleteIntent:{scope:"all",postId:post.id},deletionLock:{current:false},
   setDeleting:()=>{},setDeleteIntent:()=>{},token:async()=>{},supabase:{},
   deleteOwnedFeedPost:async()=>{if(leave==="scope")viewer.current.scope="saved";if(leave==="focus")viewer.current.focused=false;if(leave==="owner")viewer.current.uid=other;},
   setConfirmedDeletions:update=>{confirmed=update(confirmed);},rememberConfirmedFeedDeletion,
   setMessage:()=>{},contentDeletionText:()=>"",language:"en"
  });
  await remove();
  assert.deepEqual(withoutConfirmedFeedDeletions([post,survivor],confirmed,owner),[survivor]);
  assert.deepEqual(withoutConfirmedFeedDeletions([post,survivor],confirmed,other),[post,survivor]);
 }
});
test("an unconfirmed deletion does not hide a still-visible post",async()=>{
 let confirmed=new Map(),feedback;
 const remove=runInNewContext(stripTypeScriptTypes(source)+"\ncommitDeletion",{
  viewer:{current:{uid:owner,scope:"all",canRead:true,focused:true}},uid:owner,scope:"all",
  deleteIntent:{scope:"all",postId:post.id},deletionLock:{current:false},
  setDeleting:()=>{},setDeleteIntent:()=>{},token:async()=>{},supabase:{},
  deleteOwnedFeedPost:async()=>{throw Error("unconfirmed");},
  setConfirmedDeletions:update=>{confirmed=update(confirmed);},rememberConfirmedFeedDeletion,
  setMessage:value=>{feedback=value;},contentDeletionText:(_lang,value)=>value,language:"en"
 });
 await remove();
 assert.equal(feedback,"unconfirmed");
 assert.equal(confirmed.size,0);
 assert.deepEqual(withoutConfirmedFeedDeletions([post],confirmed,owner),[post]);
});
test("timeline rows and arrival snapshots both use the same confirmed deletion fence",()=>{
 assert.match(feed,/withoutConfirmedFeedDeletions\(rawRows\.posts,confirmedDeletions,uid\)/);
 assert.match(feed,/withoutConfirmedFeedDeletions\(arrivalHead\.posts,confirmedDeletions,uid\)/);
 assert.match(feed,/const visibleTimelineRows = preserveCoveredTimeline \? rows\.posts/);
 assert.match(feed,/rows\.scope !== scope[\s\S]*?\|\| !rows\.posts\.some/);
});

test("active-screen deletion removes the row immediately and keeps subsequent refreshes fenced",async()=>{
 let confirmed=new Map(),rows={scope:"all",posts:[post,survivor]},feedback;
 const remove=runInNewContext(stripTypeScriptTypes(source)+"\ncommitDeletion",{
  viewer:{current:{uid:owner,scope:"all",canRead:true,focused:true}},uid:owner,scope:"all",
  deleteIntent:{scope:"all",postId:post.id},deletionLock:{current:false},
  setDeleting:()=>{},setDeleteIntent:()=>{},token:async()=>{},supabase:{},
  deleteOwnedFeedPost:async()=>{},setConfirmedDeletions:update=>{confirmed=update(confirmed);},rememberConfirmedFeedDeletion,
  setRows:update=>{rows=update(rows);},setDrafts:()=>{},
  setMessage:value=>{feedback=value;},contentDeletionText:(_lang,value)=>value,language:"en"
 });
 await remove();
 assert.equal(feedback,"deleted");
 assert.equal(rows.posts.length,1);
 assert.equal(rows.posts[0].id,survivor.id);
 assert.deepEqual(withoutConfirmedFeedDeletions([post,survivor],confirmed,owner),[survivor]);
});
