import assert from "node:assert/strict";
import {test} from "node:test";
import {readFeedComments,deleteOwnedFeedComment} from "../src/native/feedClient.ts";

const viewer="11111111-1111-4111-8111-111111111111";
const post="22222222-2222-4222-8222-222222222222";
const comment="33333333-3333-4333-8333-333333333333";
const row={id:comment,author_id:viewer,parent_id:null,body:"Fixture",created_at:"2026-12-01T00:00:00Z",profiles:null};
function fixture({before,finish}) {
 let calls=0;
 const headers=[], filters=[];
 const db={
   auth:{async getSession(){before?.();return {data:{session:{user:{id:viewer},access_token:"fixture-viewer"}},error:null};}},
   from(table){
     assert.equal(table,"feed_post_comments");
     let deleting=false;
     const query={
       delete(){deleting=true;return query;},
       select(){return query;},order(){return query;},range(){return query;},
       eq(k,v){filters.push([k,v]);return query;},
       setHeader(k,v){headers.push([k,v]);return query;},
       async abortSignal(signal){
         assert.equal(signal.aborted,false);
         calls++;finish?.();
         return {data:deleting?[{id:comment}]:[row],error:null};
       }
     };
     return query;
   },
 };
 return {db,calls:()=>calls,headers,filters};
}

test("signed comment read accepts an active grant and pins the exact post",async()=>{
 const f=fixture({});
 const result=await readFeedComments(f.db,post,0,viewer,()=>true);
 assert.deepEqual(result.comments,[row]);
 assert.deepEqual(f.filters,[["post_id",post]]);
 assert.deepEqual(f.headers,[["Authorization","Bearer fixture-viewer"]]);
});
test("catalog revocation during auth prevents even starting the scoped comment read",async()=>{
 let current=true;
 const f=fixture({before(){current=false;}});
 await assert.rejects(readFeedComments(f.db,post,0,viewer,()=>current),/Sign in again/);
 assert.equal(f.calls(),0);
});
test("catalog revocation during scoped read discards a successful late response",async()=>{
 let current=true;
 const f=fixture({finish(){current=false;}});
 await assert.rejects(readFeedComments(f.db,post,0,viewer,()=>current),/Account changed/);
 assert.equal(f.calls(),1);
});
test("comment delete does not dispatch if the grant expires during authentication",async()=>{
 let current=true;
 const f=fixture({before(){current=false;}});
 await assert.rejects(deleteOwnedFeedComment(f.db,viewer,post,comment,()=>current),/Discussion unavailable/);
 assert.equal(f.calls(),0);
});
test("active grant delete keeps the exact signed comment, post and owner fence",async()=>{
 const f=fixture({});
 await deleteOwnedFeedComment(f.db,viewer,post,comment,()=>true);
 assert.deepEqual(f.filters,[["id",comment],["post_id",post],["author_id",viewer]]);
 assert.deepEqual(f.headers,[["Authorization","Bearer fixture-viewer"]]);
 assert.equal(f.calls(),1);
});
