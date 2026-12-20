import test from "node:test";
import assert from "node:assert/strict";
import { nativeCuratedReelsEnabled, parseNativeReelCatalog, readNativeReelCatalog } from "../src/native/nativeReelCatalog.ts";
const owner="11111111-1111-4111-8111-111111111111", post="22222222-2222-4222-8222-222222222222", author="33333333-3333-4333-8333-333333333333";
const now=Date.now(), playbackId="fixtureId123", origin="https://hoopcheck.online", endpoint=origin+"/api/hoopreels/catalog";
function row(overrides={}) { return { id:post, author_id:author, body:"A basketball highlight", created_at:new Date(now).toISOString(), status:"approved", expires_at:null, shared_post_id:null, post_kind:"media", video_url:null, image_url:null, image_urls:null, reel_source:{provider:"mux",postId:post,playbackId,hlsUrl:"https://stream.mux.com/"+playbackId+".m3u8?token=a.b.c",posterUrl:"https://image.mux.com/"+playbackId+"/thumbnail.jpg?token=a.b.c",duration:15,width:720,height:1280,expiresAt:now+600000},...overrides}; }
test("default disabled catalog makes no auth or network calls",async()=>{
 assert.equal(nativeCuratedReelsEnabled,false);
 const result=await readNativeReelCatalog({auth:{getSession(){throw Error("unexpected auth")}}},origin,owner,new AbortController().signal,()=>true,()=>{throw Error("unexpected request")});
 assert.deepEqual(result,{configured:false,posts:[]});
});
test("project only approved signed permanent posts",()=>{
 const out=parseNativeReelCatalog({configured:true,posts:[row({private_path:"ignored"})]},now);
 assert.deepEqual(Object.keys(out.posts[0]),["id","authorId","caption","createdAt","source"]);
 assert.equal(out.posts[0].source.postId,post);
 assert.deepEqual(parseNativeReelCatalog({configured:false,posts:[]},now),{configured:false,posts:[]});
});
test("reject stale, raw, malformed, duplicate and private Story rows",()=>{
 for(const input of [row({post_kind:"story"}),row({expires_at:new Date(now+60000).toISOString()}),row({status:"pending"}),row({video_url:"https://raw.invalid/video.mp4"}),row({shared_post_id:post}),row({reel_source:{...row().reel_source,postId:author}}),row({reel_source:{...row().reel_source,expiresAt:now+1000}}),row({reel_source:{...row().reel_source,hlsUrl:"https://raw.invalid/video.mp4"}})]) assert.throws(()=>parseNativeReelCatalog({configured:true,posts:[input]},now));
 for(const input of [{configured:true,posts:[row(),row()]},{configured:false,posts:[row()]},{configured:true,posts:null}]) assert.throws(()=>parseNativeReelCatalog(input,now));
});
function client(tokens=["same","same"]){let reads=0;return {auth:{getSession:async()=>({error:null,data:{session:{user:{id:owner},access_token:tokens[reads++]}}})}};}
function response(extra={}){return {ok:true,redirected:false,url:endpoint,json:async()=>({configured:true,posts:[row()]}),...extra};}
test("read pins bearer and rechecks session before exposing catalog",async()=>{
 const result=await readNativeReelCatalog(client(),origin,owner,new AbortController().signal,()=>true,async(url,opts)=>{assert.equal(url,endpoint);assert.equal(opts.headers.Authorization,"Bearer same");assert.equal(opts.redirect,"error");return response();},true);
 assert.equal(result.posts.length,1);
 await assert.rejects(readNativeReelCatalog(client(["same","new"]),origin,owner,new AbortController().signal,()=>true,async()=>response(),true));
});
test("reject redirects, canceled reads and account scope changes",async()=>{
 const c=new AbortController();let calls=0;
 await assert.rejects(readNativeReelCatalog(client(),origin,owner,c.signal,()=>true,async()=>{calls++;c.abort();return response();},true));assert.equal(calls,1);
 await assert.rejects(readNativeReelCatalog(client(),origin,owner,new AbortController().signal,()=>true,async()=>response({redirected:true}),true));
 let current=true;
 await assert.rejects(readNativeReelCatalog(client(),origin,owner,new AbortController().signal,()=>current,async()=>{current=false;return response();},true));
});


test("catalog cancellation promptly settles at session, request, JSON and final session stages",{timeout:1000},async()=>{
 for(const stage of ["session","request","json","recheck"]){
  const controller=new AbortController();let enter,release,reads=0,calls=0;
  const started=new Promise(resolve=>{enter=resolve;});
  const stall=()=>{enter();return new Promise(resolve=>{release=resolve;});};
  const session={error:null,data:{session:{user:{id:owner},access_token:"same"}}};
  const db={auth:{getSession:async()=>{reads++;return stage==="session"||stage==="recheck"&&reads===2?stall():session;}}};
  const result=readNativeReelCatalog(db,origin,owner,controller.signal,()=>true,async()=>{calls++;return stage==="request"?stall():stage==="json"?response({json:stall}):response();},true);
  await started;controller.abort();await assert.rejects(result,/Reels catalog unavailable/);
  release(stage==="request"?response():stage==="json"?{configured:true,posts:[row()]}:session);
  await new Promise(resolve=>setImmediate(resolve));assert.equal(calls,stage==="session"?0:1);assert.equal(reads,stage==="recheck"?2:1);
 }
});

test("exact Reel reads pin the canonical ID and reject unrelated responses",async()=>{
 const read=(requested)=>readNativeReelCatalog(client(),origin,owner,new AbortController().signal,()=>true,async(url)=>{
  assert.equal(url,endpoint+"?post="+requested.toLowerCase());
  return response({url});
 },true,requested);
 assert.equal((await read(post.toUpperCase())).posts[0].id,post);
 await assert.rejects(read(author));
 assert.deepEqual(parseNativeReelCatalog({configured:true,posts:[]},now,post),{configured:true,posts:[]});
});

test("browse chip accepts only real typed directory IDs from the signed catalog row",()=>{
 const parse=overrides=>parseNativeReelCatalog({configured:true,posts:[row(overrides)]},now).posts[0].tag;
 assert.deepEqual(parse({womens_club_id:owner,reel_team:{id:owner,women:true,name:"Verified club"}}),{kind:"team",id:owner,women:true,name:"Verified club"});
 assert.equal(parse({club_id:owner,reel_team:{id:author,women:false,name:"Not this club"}}),undefined);
 assert.deepEqual(parse({womens_league_id:owner}),{kind:"league",id:owner,women:true,name:"League"});
 assert.equal(parse({league_id:"https://invalid.example"}),undefined);
});
