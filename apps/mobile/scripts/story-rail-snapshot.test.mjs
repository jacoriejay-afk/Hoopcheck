import assert from 'node:assert/strict';
import test from 'node:test';
import {orderStoryRail,storyRailSnapshot,storyRailAvatarUrl} from '../src/native/storyRailSnapshot.ts';

const row=(id,author_id,expires)=>({id,author_id,expires_at:typeof expires==="number"?new Date(expires).toISOString():expires});
test("story rail preserves order, excludes blocked authors, and replaces an expired representative",()=>{
 const first=row("first","a",20),second=row("second","a",60),other=row("other","b",40);
 const rows=[first,second,other,row("blocked","c",5),row("invalid","d","invalid")];
 assert.deepEqual(storyRailSnapshot(rows,0,["c"]),{authors:[first,other],nextExpiry:20,storyCounts:new Map([["a",2],["b",1]]),firstUnseen:new Map([["a",first],["b",other]])});
 assert.deepEqual(storyRailSnapshot(rows,20,["c"]),{authors:[second,other],nextExpiry:40,storyCounts:new Map([["a",1],["b",1]]),firstUnseen:new Map([["a",second],["b",other]])});
 assert.deepEqual(storyRailSnapshot(rows,60,["c"]),{authors:[],nextExpiry:null,storyCounts:new Map(),firstUnseen:new Map()});
});
test("story rail needs no timer for an empty or fully blocked page",()=>{
 assert.deepEqual(storyRailSnapshot([],0,[]),{authors:[],nextExpiry:null,storyCounts:new Map(),firstUnseen:new Map()});
 assert.deepEqual(storyRailSnapshot([row("x","a",10)],0,["a"]),{authors:[],nextExpiry:null,storyCounts:new Map(),firstUnseen:new Map()});
});

test("Story photos use only the approved first-party avatar owned by the authorized author",()=>{
 const owner="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";
 const project="https://fixture.supabase.co";
 const url=project+"/storage/v1/object/public/profile-avatars/"+owner+"/avatar-1790000000000-safe.jpg";
 const avatar=(avatar_url,avatar_moderation_status="approved")=>({avatar_url,avatar_moderation_status});
 assert.equal(storyRailAvatarUrl(owner,avatar(url),project),url);
 for(const value of [avatar(url,"pending"),avatar(url.replace(owner,other)),avatar(url.replace("/public/","/sign/")),avatar(url+"?token=private"),avatar(url.replace(project,"https://other.test")),avatar(null)])assert.equal(storyRailAvatarUrl(owner,value,project),null);
 assert.equal(storyRailAvatarUrl(owner,avatar(url),undefined),null);
});

test("a ring stays unseen until every currently visible Story for that author was displayed",()=>{
 const a=row("a-first","a",60),a2=row("a-second","a",75),b=row("b-first","b",80);
 assert.deepEqual(storyRailSnapshot([a,a2,b],1,["b"],new Map([[a.id,60],[a2.id,76]])).firstUnseen,new Map([["a",a2]]));
 assert.equal(storyRailSnapshot([a,a2,b],1,["b"],new Map([[a.id,60],[a2.id,75]])).firstUnseen.size,0);
 assert.deepEqual(storyRailSnapshot([a,a2,b],75,[],new Map()).firstUnseen,new Map([["b",b]]));
});

test("Your Story is distinct and unviewed people precede viewed in server-stable order",()=>{
 const viewed1=row("v","v",70), own=row("mine","me",90), fresh=row("u","u",60), viewed2=row("v2","v2",80);
 const result=storyRailSnapshot([viewed1,own,fresh,viewed2],0,[],new Map([["v",70],["v2",80]]));
 assert.deepEqual(orderStoryRail(result.authors,"me",result.firstUnseen),{own,network:[fresh,viewed1,viewed2]});
 assert.deepEqual(orderStoryRail(result.authors,"not-present",result.firstUnseen),{own:undefined,network:[own,fresh,viewed1,viewed2]});
});
