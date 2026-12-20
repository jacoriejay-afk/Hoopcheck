import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {stripTypeScriptTypes} from "node:module";
import {clearConfirmedCommentDraft} from "../src/native/commentDraftMemory.ts";
const feed=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
const source=feed.slice(feed.indexOf("  function sendTextComment()"),feed.indexOf("  // Keep the modal host mounted"));
const owner="owner",post={id:"post"},entry={text:"Nice game",expiresAt:Date.now()+10000};
function fixture({beforeSend,afterSend,changedDraft=false,malformed=false,withReply=false,validReply=false,pendingOffset}={}){
 const epoch={current:1},viewer={current:{uid:owner,scope:"feed",canRead:true,focused:true}};
 const replyContext={current:{owner,scope:"feed",postId:post.id,canWrite:true,visible:[]}};
 let drafts={owner,entries:new Map([[post.id,entry]])},comments={owner,values:{[post.id]:{rows:[],more:true,offset:0,loading:pendingOffset!==undefined,error:""}}};
 const commentRequests={current:new Map(pendingOffset===undefined?[]:[[post.id,{offset:pendingOffset}]])};
 const calls=[];let completion=Promise.resolve(),reply=withReply?{owner,postId:post.id,id:"parent"}:null;
 const send=runInNewContext(stripTypeScriptTypes(source)+"\nsendTextComment",{
  post,uid:owner,scope:"feed",canWrite:true,draftEntry:entry,commentDraft:entry.text,isExpiredCommentDraft:()=>false,isLegacyGifOnlyReply:()=>false,
  viewer,replyContext,commentEpoch:epoch,requests:{current:new Set()},commentRequests,replyTarget:reply,
  setOutboundComments:()=>{},action:(_key,task)=>{completion=task();},token:async()=>{beforeSend?.({viewer,epoch,replyContext});return "fixture";},
  allowReplyIntent:()=>validReply,origin:"https://example.invalid",firstPartyTextFormFetch:()=>{},
  moderateFeedText:async(_origin,_token,_kind,_text,_post,_fetch,parent)=>{calls.push("send");if(withReply)assert.equal(parent,"parent");if(changedDraft)drafts={owner,entries:new Map([[post.id,{text:"New edit",expiresAt:entry.expiresAt}]])};afterSend?.({viewer,epoch,replyContext});return malformed?null:{id:"receipt",author_id:owner,body:entry.text,created_at:"2026-12-20",parent_id:null};},
  setDrafts:update=>{drafts=update(drafts);},clearConfirmedCommentDraft,
  setComments:update=>{comments=update(comments);},account:{user:{displayName:"Member"}},
  setReply:update=>{reply=update(reply);},loadComments:async(id,offset)=>{calls.push([id,offset]);}
 });
 return {async run(){send();await completion;},calls,get drafts(){return drafts;},get comments(){return comments;}};
}
test("closing the thread or changing scope during token lookup prevents any write",async()=>{
 for(const beforeSend of [({viewer})=>{viewer.current.scope="other";},({viewer})=>{viewer.current.focused=false;},({replyContext})=>{replyContext.current.postId=undefined;},({epoch})=>{epoch.current++;}]){
  const f=fixture({beforeSend});await f.run();assert.equal(f.calls.length,0);assert.equal(f.drafts.entries.get(post.id),entry);
 }
 const reply=fixture({withReply:true});await reply.run();assert.equal(reply.calls.length,0);
});
test("a confirmed send retires the exact draft after navigation but does not update stale thread UI",async()=>{
 const f=fixture({afterSend:({epoch,viewer})=>{epoch.current++;viewer.current.scope="other";}});
 await f.run();
 assert.deepEqual(f.calls,["send"]);assert.equal(f.drafts.entries.has(post.id),false);assert.equal(f.comments.values[post.id].rows.length,0);
 const edited=fixture({changedDraft:true,afterSend:({epoch})=>{epoch.current++;}});await edited.run();assert.equal(edited.drafts.entries.get(post.id).text,"New edit");
});
test("only a confirmed reply clears its draft and restarts the interrupted read at the same offset",async()=>{
 for(const pendingOffset of [0,50,100]){
  const f=fixture({pendingOffset});await f.run();
  assert.deepEqual(f.calls,["send",[post.id,pendingOffset]]);
  assert.equal(f.drafts.entries.has(post.id),false);assert.equal(f.comments.values[post.id].rows[0].id,"receipt");
  assert.equal(f.comments.values[post.id].offset,0);assert.equal(f.comments.values[post.id].more,true);
 }
 const invalid=fixture({malformed:true});await assert.rejects(invalid.run(),/couldn’t be confirmed/);assert.equal(invalid.drafts.entries.get(post.id),entry);
});
test("failed pagination retries the attempted offset, without advancing the last confirmed page",()=>{
 assert.match(feed,/retryOffset:offset/);
 assert.match(feed,/loadComments\(post\.id,page\.retryOffset\?\?0\)/);
 assert.match(feed,/offset: previous\.owner === owner \? previous\.values\[postId\]\?\.offset \?\? 0 : 0, loading: true/);
});

test("a valid reply retains its parent ID through session verification",async()=>{
 const f=fixture({withReply:true,validReply:true});
 await f.run();assert.deepEqual(f.calls,["send"]);assert.equal(f.drafts.entries.has(post.id),false);
});
test("real pagination handler keeps the last successful boundary during a failed read and retries exactly",async()=>{
 const paginationSource=feed.slice(feed.indexOf("  const loadComments = useCallback("),feed.indexOf("  useEffect(() => {\n    if (params.comments",feed.indexOf("  const loadComments = useCallback(")));
 let comments={owner,values:{[post.id]:{rows:[{id:"existing",created_at:"2026-12-19"}],more:true,offset:0,loading:false,error:""}}};
 const requested=[];let gate;
 const load=runInNewContext(stripTypeScriptTypes(paginationSource)+"\nloadComments",{
  useCallback:fn=>fn,uid:owner,canRead:true,focused:true,scope:"feed",linkedId:undefined,sharedComment:undefined,
  commentEpoch:{current:1},commentRequests:{current:new Map()},viewer:{current:{uid:owner,scope:"feed",canRead:true}},
  setComments:update=>{comments=update(comments);},supabase:{},
  readFeedComments:(_client,_post,offset)=>{requested.push(offset);return new Promise((resolve,reject)=>{gate={resolve,reject};});},
 });
 const pending=load(post.id,50);
 assert.equal(comments.values[post.id].offset,0);assert.equal(comments.values[post.id].more,true);assert.equal(comments.values[post.id].loading,true);
 gate.reject(Error("offline"));await pending;
 assert.equal(comments.values[post.id].offset,0);assert.equal(comments.values[post.id].retryOffset,50);assert.equal(comments.values[post.id].more,true);
 const retry=load(post.id,comments.values[post.id].retryOffset);
 gate.resolve({comments:[{id:"older",created_at:"2026-12-18"}],more:false});await retry;
 assert.deepEqual(requested,[50,50]);assert.equal(comments.values[post.id].offset,50);assert.equal(comments.values[post.id].more,false);
 assert.equal(comments.values[post.id].rows.length,2);
});
