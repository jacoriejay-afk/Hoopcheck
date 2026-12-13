import test from 'node:test';
import assert from 'node:assert/strict';
import {requestProfileWatchlist,alertKeys} from '../src/native/watchlistClient.ts';
import {readTrustIndex} from '../src/native/trustIndex.ts';
import {createChatOutbox,chatOutboxKey} from '../src/native/hoopChatOutboxCore.ts';
const owner='11111111-1111-4111-8111-111111111111',targetId='22222222-2222-4222-8222-222222222222',id='33333333-3333-4333-8333-333333333333';
const origin='https://api.fixture.test',token='fixture-token',target={targetType:'team',targetId};
const row={id,...target,targetName:'Club',targetSide:'womens',follow:true,notify:true,createdAt:'2026-12-06',alerts:Object.fromEntries(alertKeys.map(k=>[k,false]))};
const response=(url,payload,overrides={})=>({ok:true,status:200,url,redirected:false,json:async()=>payload,...overrides});
for(const follow of [true,false])test(`profile ${follow?'follow':'unfollow'} confirms persisted exact target with no duplicate writes`,async()=>{
 const action=follow?{kind:'follow-target',...target}:{kind:'update',id,key:'follow',value:false};
 const calls=[],saved={...row,follow};let checks=0;
 const result=await requestProfileWatchlist(origin,token,action,target,follow?null:row,new AbortController().signal,async()=>{checks++},async(url,init)=>{
  calls.push(init.method??'GET');assert.equal(init.headers.Authorization,'Bearer '+token);assert.equal(new URL(url).origin,origin);
  return response(url,init.method?{entry:saved}:{entries:[saved]});
 });
 assert.deepEqual(result,[saved]);assert.deepEqual(calls,[follow?'POST':'PATCH','GET']);assert.equal(checks,3);
});
for(const type of ['missing','changed','other-side','other-id','redirect','missing-url'])test(`profile follow rejects ${type} without replaying mutation`,async()=>{
 let writes=0,reads=0;
 await assert.rejects(requestProfileWatchlist(origin,token,{kind:'follow-target',...target},target,null,new AbortController().signal,async()=>{},async(url,init)=>{
  if(init.method){writes++;return response(url,{entry:row});}reads++;
  return response(type==='missing-url'?'':url,{entries:type==='missing'?[]:[{...row,...(type==='changed'?{follow:false}:type==='other-side'?{targetSide:'mens'}:type==='other-id'?{id:owner}:{})}]},type==='redirect'?{redirected:true}:{});
 }));assert.equal(writes,1);assert.equal(reads,1);
});
test('session change after follow receipt blocks the readback and never repeats the write',async()=>{
 let checks=0,calls=0;
 await assert.rejects(requestProfileWatchlist(origin,token,{kind:'follow-target',...target},target,null,new AbortController().signal,async()=>{if(++checks===2)throw Error('Account changed')},async(url)=>{calls++;return response(url,{entry:row})}),/Account changed/);
 assert.equal(calls,1);
});
test('wrong profile target and foreign update ID are rejected before transport',async()=>{
 const never=()=>assert.fail('No fetch');
 await assert.rejects(requestProfileWatchlist(origin,token,{kind:'follow-target',targetType:'team',targetId:owner},target,null,new AbortController().signal,async()=>{},never));
 await assert.rejects(requestProfileWatchlist(origin,token,{kind:'update',id:owner,key:'follow',value:false},target,row,new AbortController().signal,async()=>{},never));
});
const score={scores:{[targetId]:{tier:'premium',score:80,reviewCount:5,verifiedReviewCount:3}}};
for(const type of ['redirect','foreign-url','missing-url'])test(`Trust Index rejects ${type} before parsing protected data`,async()=>{
 let parsed=0;
 await assert.rejects(readTrustIndex(origin,token,'team',targetId,undefined,async(url)=>response(type==='foreign-url'?'https://other.test':type==='missing-url'?'':url,score,{redirected:type==='redirect',json:async()=>{parsed++;return score}})),/unavailable/);
 assert.equal(parsed,0);
});
test('Trust Index refuses unsafe token and pre-aborted request',async()=>{
 const never=()=>assert.fail('No fetch');const c=new AbortController();c.abort();
 for(const invalid of ['two tokens','x'.repeat(8193)])await assert.rejects(readTrustIndex(origin,invalid,'team',targetId,undefined,never));
 await assert.rejects(readTrustIndex(origin,token,'team',targetId,c.signal,never));
});
for(const phase of ['fetch','json'])test(`Trust Index settles cancellation during stalled ${phase}`,async()=>{
 const c=new AbortController();let start;const entered=new Promise(r=>{start=r});
 const stall=()=>{start();return new Promise(()=>{})};
 const promise=readTrustIndex(origin,token,'team',targetId,c.signal,async(url)=>phase==='fetch'?stall():response(url,score,{json:stall}));
 await entered;c.abort();await assert.rejects(promise,/unavailable/);
});
for(const behavior of ['dropped','wrong-id'])test(`HoopChat never sends when opaque retry ID storage is ${behavior}`,async()=>{
 let value=null,network=0;
 const storage={get:async()=>value,set:async()=>{if(behavior==='wrong-id')value=owner},remove:async()=>{value=null}};
 const client={auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:token}}})},from(){network++;throw Error('Unexpected mutation')}};
 const outbox=createChatOutbox(storage,async(k,fn)=>fn(),()=>id);
 await assert.rejects(outbox.send(client,owner,targetId,'draft',undefined,'Bearer '+token,new AbortController().signal,false),/Delivery verification unavailable/);assert.equal(network,0);
});
test('HoopChat stores only the confirmed opaque ID, reuses it after lost acknowledgement, and never duplicates',async()=>{
 const data=new Map();let saved=null,attempts=0;
 const storage={get:async k=>data.get(k)??null,set:async(k,v)=>data.set(k,v),remove:async k=>data.delete(k)};
 const client={auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:token}}})},from(){const q={select(){return q},eq(){return q},setHeader(){return q},abortSignal(){return q},maybeSingle:async()=>({data:saved,error:null}),insert(m){attempts++;saved=m;return {setHeader:()=>({abortSignal:async()=>({error:{code:'503'}})})}}};return q}};
 const make=()=>createChatOutbox(storage,async(k,fn)=>fn(),()=>id),signal=new AbortController().signal;
 await assert.rejects(make().send(client,owner,targetId,'private message',undefined,'Bearer '+token,signal,false));
 assert.deepEqual([...data.values()],[id]);assert.equal(data.get(chatOutboxKey(owner,targetId)),id);
 assert.equal(await make().send(client,owner,targetId,'private message',undefined,'Bearer '+token,signal,false),'sent');assert.equal(attempts,1);assert.equal(data.size,0);
});
