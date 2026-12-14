import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {consumeFeedLookahead,feedLookaheadCursor} from "../src/native/feedLookahead.ts";
import {readFeedPhotoInMemory} from "../src/native/feedPhotoMemory.ts";
import {authorizedFeedMediaGrant} from "../src/native/feedClient.ts";
const cursor={id:"11111111-1111-4111-8111-111111111111",created_at:"2026-12-14T10:31:03Z"};
const state={scope:"verified-regular-feed",generation:42,eligible:true,cursor,rowCount:20,loading:false,error:false};
const edge={scope:state.scope,generation:state.generation,attemptedCursor:null};
test("automatic lookahead consumes only a fresh permitted page at an armed scroll",()=>{
 assert.equal(consumeFeedLookahead(edge,state),feedLookaheadCursor(cursor));
 for(const change of [{loading:true},{error:true},{eligible:false},{rowCount:0},{scope:"new-owner"},{generation:43},{cursor:null}])assert.equal(consumeFeedLookahead(edge,{...state,...change}),null);
 assert.equal(consumeFeedLookahead(null,state),null);
 assert.equal(consumeFeedLookahead({...edge,attemptedCursor:feedLookaheadCursor(cursor)},state),null);
});
test("browser photos use a bounded memory read without cache, redirects, or browser credentials",async()=>{
 const abort=new AbortController();
 const url="https://example.test/fixture";
 const blob=await readFeedPhotoInMemory(url,abort.signal,async(input,options)=>{
   assert.equal(input,url);assert.deepEqual(options,{signal:abort.signal,cache:"no-store",redirect:"error",credentials:"omit"});
   return new Response("small",{headers:{"content-type":"image/png"}});
 });
 assert.equal(await blob.text(),"small"); assert.equal(blob.type,"image/png");
 for(const headers of [{"content-type":"text/html"},{"content-type":"image/png","content-length":"12582913"},{"content-type":"image/png","content-length":"garbage"}]){
   await assert.rejects(readFeedPhotoInMemory(url,abort.signal,async()=>new Response("x",{headers})));
 }
 abort.abort();
 await assert.rejects(readFeedPhotoInMemory(url,abort.signal,async()=>new Response("x",{headers:{"content-type":"image/png"}})));
});
test("Feed media grants require bounded server TTL; originals cannot be shown after an unverified grant",async()=>{
 const now=Date.now(),uri="https://fixture.test/storage/v1/object/sign/feed/photo.png?token=fixture";
 const get=expiry=>authorizedFeedMediaGrant("https://api.test","https://fixture.test","fixture-token",cursor.id,"fixture-photo.png",undefined,async()=>Response.json({url:uri,expires_in:expiry}));
 const result=await get(60);assert.equal(result.uri,uri);assert.ok(result.expiresAt>=now+59000&&result.expiresAt<=Date.now()+60000);
 for(const expiry of [undefined,0,61,"60",1.5])await assert.rejects(get(expiry));
 const source=readFileSync(new URL("../components/FeedMedia.tsx",import.meta.url),"utf8");
 assert.match(source,/cachePolicy="none"/);
 assert.match(source,/URL\.revokeObjectURL/);
 assert.doesNotMatch(source,/Image\.getSize|memory-disk|\.prefetch/);
});
