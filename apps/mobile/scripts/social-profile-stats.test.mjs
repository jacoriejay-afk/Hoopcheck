import assert from "node:assert/strict";
import { test } from "node:test";
import { verifiedSocialCount, profileCountRows } from "../src/native/socialProfileStats.ts";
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
