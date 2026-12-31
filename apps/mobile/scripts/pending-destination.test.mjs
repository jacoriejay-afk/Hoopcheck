import assert from 'node:assert/strict';import{test}from'node:test';import{rememberDestination,takeDestination}from'../src/native/pendingDestination.ts';
test('protected membership, settings and directory links survive sign-in once without retaining credentials',()=>{
 for(const path of['/membership','/settings','/coaches','/dashboard','/account/security']){rememberDestination(path+'?access_token=private&refresh_token=private#private');assert.equal(takeDestination(),path);assert.equal(takeDestination(),null);}
});
test('post, game and bounded search context survive while unrelated fields and external routes are discarded',()=>{
 const id='11111111-1111-4111-8111-111111111111';rememberDestination('/feed?post='+id+'&token=private');assert.equal(takeDestination(),'/feed?post='+id);rememberDestination('/fan-live?gameId='+id+'&code=private');assert.equal(takeDestination(),'/fan-live?gameId='+id);rememberDestination('/search?q='+'x'.repeat(200)+'&code=private');assert.equal(takeDestination(),'/search?q='+'x'.repeat(100));
 for(const path of['//other.test/account','https://other.test/account','/auth/callback?code=private','/reset-password?code=private','/membership?'+('x'.repeat(9000))]){rememberDestination(path);assert.equal(takeDestination(),null);}
});

test("group pages retain only validated slugs through sign-in",()=>{
 rememberDestination("/hoopgroups/players-network?token=private");
 assert.equal(takeDestination(),"/hoopgroups/players-network");
 rememberDestination("/hoopgroups/Bad%20Slug");
 assert.equal(takeDestination(),null);
});

test("conversation and private group navigation hints survive sign-in without becoming authorization",()=>{
 const id="A1111111-1111-4111-8111-111111111111";
 for(const [route,key] of [["/messages","conversation"],["/messages","thread"],["/hoopgroups","invitation"],["/hoopgroups","channel"]]){
  rememberDestination(route+"?"+key+"="+id+"&access_token=private#private");
  assert.equal(takeDestination(),route+"?"+key+"="+id.toLowerCase());
  assert.equal(takeDestination(),null);
  rememberDestination(route+"?"+key+"=not-a-uuid");
  assert.equal(takeDestination(),route);
  rememberDestination(route+"?"+key+"="+id+"&"+key+"="+id);
  assert.equal(takeDestination(),route);
 }
 rememberDestination("/messages?conversation="+id+"&thread="+id);assert.equal(takeDestination(),"/messages");
 rememberDestination("/hoopgroups?invitation="+id+"&channel="+id);assert.equal(takeDestination(),"/hoopgroups");
 rememberDestination("/hoopgroups?group=players-network");assert.equal(takeDestination(),"/hoopgroups?group=players-network");
});


test("pre-sign survives authentication; duplicate and malformed resource hints are discarded",()=>{
 const id="11111111-1111-4111-8111-111111111111",bad="-".repeat(36);
 rememberDestination("/pre-sign?token=private");assert.equal(takeDestination(),"/pre-sign");
 for(const [route,key] of [["/feed","post"],["/fan-live","gameId"]]){
  for(const query of [key+"="+bad,key+"="+id+"&"+key+"="+id]){rememberDestination(route+"?"+query);assert.equal(takeDestination(),route);}
 }
 rememberDestination("/hoopgroups?invitation="+id+"&group=players-network");assert.equal(takeDestination(),"/hoopgroups");
});


test("feed fragment navigation survives sign-in without retaining competing hints or credentials",()=>{
 const id="11111111-1111-4111-8111-111111111111";
 rememberDestination("/feed?token=private#post-"+id);assert.equal(takeDestination(),"/feed?post="+id);
 rememberDestination("/feed?post="+id+"#post-"+id);assert.equal(takeDestination(),"/feed");
 rememberDestination("/feed#post-malformed");assert.equal(takeDestination(),"/feed");
});

test("exact Reel, comments, private group notice and deletion-review intent survive the sign-in boundary",()=>{
 const id="A1111111-1111-4111-8111-111111111111", lower=id.toLowerCase();
 for(const [input,output] of [
  ["/reels?post="+id,"/reels?post="+lower],
  ["/reels?post="+id+"&post="+id,"/feed"],
  ["/reels?post=invalid","/feed"],
  ["/reels?post=","/feed"],
  ["/reels","/reels"],
  ["/feed?post="+id+"&comments=1","/feed?post="+lower+"&comments=1"],
  ["/feed?comments=1","/feed"],
  ["/messages?groupNotice="+id,"/messages?groupNotice="+lower],
  ["/messages?groupNotice="+id+"&thread="+id,"/messages"],
  ["/account/privacy-center?request=deletion","/account/privacy-center?request=deletion"],
  ["/account/privacy-center?request=deletion&request=deletion","/account/privacy-center"],
 ]){
   rememberDestination(input+(input.includes("?")?"&":"?")+"access_token=private#private");
   assert.equal(takeDestination(),output);
   assert.equal(takeDestination(),null);
 }
});

test("account and review destinations survive sign-in without unrelated parameters",()=>{
 for(const path of ["/account/verification","/account/delete","/account/watchlist","/account/creator-showcase","/account/reel-submissions","/account/attendance","/coaches/abc/review","/leagues/abc/review"]){
  rememberDestination(path+"?token=private");assert.equal(takeDestination(),path);
 }
 rememberDestination("/account/privacy-center?request=export&token=private");
 assert.equal(takeDestination(),"/account/privacy-center?request=export");
});

test("native route resolver preserves only approved account and review paths",async()=>{
 const {nativeDestination}=await import("../src/native/deepLinks.ts");
 for(const path of ["/account/verification","/account/delete","/coaches/abc/review","/leagues/abc/review"]){
  assert.equal(nativeDestination(path+"?token=private"),path);
 }
 assert.equal(nativeDestination("/account/privacy-center?request=export&token=private"),"/account/privacy-center?request=export");
 assert.equal(nativeDestination("/account/privacy-center?request=export&request=deletion"),"/account/privacy-center");
 assert.equal(nativeDestination("https://other.test/account/delete"),"/");
});
