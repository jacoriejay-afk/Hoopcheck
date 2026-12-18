import assert from "node:assert/strict";
import test from "node:test";
import {commentOriginalFilename,downloadCommentOriginal,loadCommentOriginals,validateCommentOriginals} from "../apps/mobile/src/native/accountExportCommentMedia.ts";

const origin="https://hoopcheck.online", endpoint=origin+"/api/account/export-comment-media";
const job="00000000-1111-2222-3333-444444444440",id="00000000-1111-2222-3333-444444444441";
const gif=new TextEncoder().encode("GIF89a");
const item={id,media_type:"image/gif",bytes:gif.length};
const manifest={version:"inline-comment-media-v1",job_id:job,complete:false,items:[item],next_after:null};
const json=(value,headers={})=>Response.json(value,{headers:{"Cache-Control":"private, no-store",...headers}});
function fetched(response,url=endpoint){
 Object.defineProperty(response,"url",{value:url});
 return response;
}
test("manifest and binary requests are explicit exact v9 bearer requests; bytes and local filename match",async()=>{
 const controller=new AbortController(), calls=[];
 const fetcher=async(url,init)=>{
  calls.push([url,init.headers,JSON.parse(init.body)]);
  return fetched(calls.length===1?json(manifest):new Response(gif,{headers:{"Content-Type":"image/gif","Content-Length":String(gif.length),"Cache-Control":"no-store"}}));
 };
 const loaded=await loadCommentOriginals(origin,"token",job,null,controller.signal,fetcher);
 assert.equal(loaded.complete,false);assert.deepEqual(loaded.items,[item]);
 const bytes=await downloadCommentOriginal(origin,"token",job,loaded.items[0],controller.signal,fetcher);
 assert.deepEqual(bytes,gif);
 assert.equal(commentOriginalFilename(item),"hoopcheck-comment-"+id+".gif");
 for(const [url,headers] of calls){
  assert.equal(url,endpoint);assert.equal(headers.Authorization,"Bearer token");
  assert.equal(headers["x-hoopcheck-export-scope"],"owned-records-v9-comment-media");
 }
 assert.deepEqual(calls.map(call=>call[2]),[{action:"manifest",after:null,job},{action:"download",item:id,job}]);
});

test("rejects a false completeness claim, mismatched job, path-bearing metadata, cursor errors, and sizes over the cap",()=>{
 for(const candidate of [
  {...manifest,complete:true}, {...manifest,job_id:id}, {...manifest,provider:"storage"},
  {...manifest,items:[{...item,url:"https://another.invalid"}]}, {...manifest,items:[{...item,bytes:2097153}]},
  {...manifest,next_after:id}, {...manifest,items:[{...item,media_type:"image/svg+xml"}]},
 ]) assert.throws(()=>validateCommentOriginals(candidate,job,null));
 assert.throws(()=>validateCommentOriginals(manifest,job,id));
});

test("rejects redirects, missing no-store, mismatched content type, actual or declared length, and incorrect file signature",async()=>{
 const headers={"Content-Type":"image/gif","Content-Length":String(gif.length),"Cache-Control":"no-store"};
 for(const [body,overrides,url] of [
  [gif,{},"https://another.invalid/file"], [gif,{"Cache-Control":"public"}],
  [gif,{"Content-Type":"image/png"}], [gif,{"Content-Length":"3"}],
  [new Uint8Array(7),{}], [new Uint8Array(5),{}], [new Uint8Array(6),{}],
 ]) await assert.rejects(downloadCommentOriginal(origin,"token",job,item,new AbortController().signal,
   async()=>fetched(new Response(body,{headers:{...headers,...overrides}}),url)));
});
