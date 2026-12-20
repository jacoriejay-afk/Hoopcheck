import assert from "node:assert/strict";
import { test } from "node:test";
import { countLabel, verifiedSocialCount, profileCountRows, verifiedProfileHighlights, visibleProfileHighlights } from "../src/native/socialProfileStats.ts";

test("count labels use a single grammatical path without inventing a count", ()=>{
  assert.equal(countLabel(1,"Follower","Followers"),"Follower");
  assert.equal(countLabel("1","Follower","Followers"),"Follower");
  for(const value of [0,2,null,undefined,true]) assert.equal(countLabel(value,"Follower","Followers"),"Followers");
  assert.deepEqual(profileCountRows({posts:1,followers:1,following:null},false),[{label:"Post",value:1},{label:"Follower",value:1}]);
});
test("accept exact integer counts and RPC bigint strings",()=>{
  for(const value of [0,1,12345,"0","12345"]) assert.equal(verifiedSocialCount(value),Number(value));
});
test("reject null and fabricated counts",()=>{
  for(const value of [null,undefined,false,true,""," ","1.5",-1,1.2,NaN,Infinity,Number.MAX_SAFE_INTEGER+1,"9007199254740993",{}]) assert.equal(verifiedSocialCount(value),null);
});
test("own profile includes genuine zero counts and following",()=>{
  assert.deepEqual(profileCountRows({posts:0,followers:0,following:2},true),[{label:"Posts",value:0},{label:"Followers",value:0},{label:"Following",value:2}]);
});
test("other profiles never disclose following and ambiguous follower zero",()=>{
  assert.deepEqual(profileCountRows({posts:4,followers:0,following:7},false),[{label:"Posts",value:4}]);
  assert.deepEqual(profileCountRows({posts:null,followers:12,following:7},false),[{label:"Followers",value:12}]);
});
test("unavailable results are omitted",()=>{
  assert.deepEqual(profileCountRows({posts:null,followers:null,following:null},true),[]);
});

test("profile highlights accept only approved, pinned, nonexpiring posts for the exact profile",()=>{
 const profile="11111111-1111-4111-8111-111111111111",id="22222222-2222-4222-8222-222222222222";
 const row={id,author_id:profile,status:"approved",is_pinned:true,expires_at:null,post_kind:"discussion",body:"Highlight"};
 assert.deepEqual(verifiedProfileHighlights([row],profile),[{id,body:"Highlight"}]);
 for(const patch of [{author_id:id},{status:"pending"},{is_pinned:false},{expires_at:"2026-12-12"},{post_kind:"story"},{post_kind:null},{body:42},{id:"invalid"}])
  assert.deepEqual(verifiedProfileHighlights([{...row,...patch}],profile),[]);
 assert.deepEqual(verifiedProfileHighlights([row,row],profile),[]);
 assert.deepEqual(verifiedProfileHighlights(null,profile),[]);
});
test("profile highlight archive receipts are bound to viewer and requested posts",()=>{
 const viewer="11111111-1111-4111-8111-111111111111",id="22222222-2222-4222-8222-222222222222",other="33333333-3333-4333-8333-333333333333";
 const pins=[{id,body:"one"},{id:other,body:null}];
 assert.deepEqual(visibleProfileHighlights(pins,[],viewer),pins);
 assert.deepEqual(visibleProfileHighlights(pins,[{post_id:id,user_id:viewer}],viewer),[pins[1]]);
 for(const bad of [null,[{post_id:id,user_id:other}],[{post_id:viewer,user_id:viewer}],[{post_id:id,user_id:viewer},{post_id:id,user_id:viewer}]])
  assert.deepEqual(visibleProfileHighlights(pins,bad,viewer),[]);
});
