import {test} from "node:test";import assert from "node:assert/strict";
import {readGroupChannelAccess,readGroupBlockedIds} from "../src/native/hoopGroupsChannelAccess.ts";
const space="11111111-1111-4111-8111-111111111111",channel="22222222-2222-4222-8222-222222222222";
function mock(s,c){return {from(t){const q={select(){return q;},eq(){return q;},setHeader(k,v){assert.equal(k,"Authorization");assert.equal(v,"Bearer token");return q;},abortSignal(){return q;},async maybeSingle(){return {data:t==="hoop_group_spaces"?s:c,error:null};}};return q;}};}
test("private space or channel never authorizes raw realtime subscription; revocation returns no access",async()=>{
 const s={id:space,visibility:"public"},c={id:channel,space_id:space,visibility:"public"},call=(a,b)=>readGroupChannelAccess(mock(a,b),space,channel,"Bearer token",new AbortController().signal);
 assert.deepEqual(await call(s,c),{spaceVisible:true,channelVisible:true,private:false});
 assert.equal((await call({...s,visibility:"private"},c)).private,true);
 assert.equal((await call(s,{...c,visibility:"private"})).private,true);
 assert.deepEqual(await call(s,null),{spaceVisible:true,channelVisible:false,private:true});
 assert.deepEqual(await call(null,null),{spaceVisible:false,channelVisible:false,private:true});
 await assert.rejects(call(s,{...c,space_id:channel}));
});

test("blocked-account pagination is complete, fixed-bearer and fail-closed on malformed or excessive results",async()=>{
 const owner=space,ids=Array.from({length:105},(_,i)=>"33333333-3333-4333-8333-"+String(i+1).padStart(12,"0"));
 const signal=new AbortController().signal;
 let pages=0;
 function db(rows,override){return {from(table){
  assert.equal(table,"user_blocks");let after=null;
  const q={select(v){assert.equal(v,"blocked_id");return q;},eq(k,v){assert.deepEqual([k,v],["blocker_id",owner]);return q;},order(k,v){assert.equal(k,"blocked_id");assert.deepEqual(v,{ascending:true});return q;},limit(v){assert.equal(v,100);return q;},setHeader(k,v){assert.deepEqual([k,v],["Authorization","Bearer token"]);return q;},abortSignal(v){assert.equal(v,signal);return q;},gt(k,v){assert.equal(k,"blocked_id");after=v;return q;},then(resolve){pages++;return Promise.resolve(override??{data:rows.filter(id=>after===null||id>after).slice(0,17).map(blocked_id=>({blocked_id})),error:null}).then(resolve);}};return q;
 }};}
 assert.deepEqual([...await readGroupBlockedIds(db(ids),owner,"Bearer token",signal)],ids);assert.equal(pages,8);
 for(const data of [[{blocked_id:"invalid"}],[{blocked_id:owner}],[{blocked_id:ids[0]},{blocked_id:ids[0]}],[{blocked_id:ids[1]},{blocked_id:ids[0]}],null])await assert.rejects(readGroupBlockedIds(db([],{data,error:null}),owner,"Bearer token",signal));
 const tooMany=Array.from({length:501},(_,i)=>"33333333-3333-4333-8333-"+String(i+1).padStart(12,"0"));
 await assert.rejects(readGroupBlockedIds(db(tooMany),owner,"Bearer token",signal));
 await assert.rejects(readGroupBlockedIds(db([], {data:[],error:{code:"42501"}}),owner,"Bearer token",signal));
});
