import assert from 'node:assert/strict';
import test from 'node:test';
import {storyRailSnapshot} from '../src/native/storyRailSnapshot.ts';

const row=(id,author_id,expires)=>({id,author_id,expires_at:typeof expires==="number"?new Date(expires).toISOString():expires});
test("story rail preserves order, excludes blocked authors, and replaces an expired representative",()=>{
 const first=row("first","a",20),second=row("second","a",60),other=row("other","b",40);
 const rows=[first,second,other,row("blocked","c",5),row("invalid","d","invalid")];
 assert.deepEqual(storyRailSnapshot(rows,0,["c"]),{authors:[first,other],nextExpiry:20});
 assert.deepEqual(storyRailSnapshot(rows,20,["c"]),{authors:[second,other],nextExpiry:40});
 assert.deepEqual(storyRailSnapshot(rows,60,["c"]),{authors:[],nextExpiry:null});
});
test("story rail needs no timer for an empty or fully blocked page",()=>{
 assert.deepEqual(storyRailSnapshot([],0,[]),{authors:[],nextExpiry:null});
 assert.deepEqual(storyRailSnapshot([row("x","a",10)],0,["a"]),{authors:[],nextExpiry:null});
});
