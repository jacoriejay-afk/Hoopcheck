import {test} from 'node:test';
import assert from 'node:assert/strict';
import {arenaSelfUrl,submitArenaSelf,readArenaSelfHistory,readArenaSelfStatus,parseSelfReceipt,parseSelfHistory} from '../src/native/arenaSelfCheckIn.ts';
import {withGamePredictionSession,gamePredictionTransport} from '../src/native/gamePredictionSession.ts';
const owner='11111111-1111-4111-8111-111111111111',game='22222222-2222-4222-8222-222222222222';
const origin='https://acceptance.example.test',endpoint=origin+'/api/native2/arena-self-checkin';
const receipt={mode:'self_reported',status:'self_reported',gameId:game};
const history={mode:'self_reported',attendance:[{gameId:game,recordedAt:'2026-12-01T00:00:00Z',status:'self_reported'}]};
const response=(url,body,extra={})=>({ok:true,status:200,redirected:false,url,json:async()=>body,...extra});
const fresh=()=>new AbortController().signal;
test('arena exact configured origin is used for check-in and history, with no owner or location in body',async()=>{
 const calls=[];const request=async(url,init)=>{calls.push([url,JSON.parse(init.body)]);assert.equal(init.headers.Authorization,'Bearer fixture');assert.equal(init.redirect,'error');return response(url,calls.length===1?receipt:history);};
 assert.equal(await submitArenaSelf(game,true,'fixture',fresh(),request,origin),'self_reported');
 assert.equal((await readArenaSelfHistory('fixture',fresh(),request,origin)).length,1);
 assert.deepEqual(calls,[[endpoint,{action:'checkin',gameId:game,consent:true}],[endpoint,{action:'history'}]]);
});
test('invalid arena origins and absent consent do not dispatch',async()=>{
 for(const bad of ['http://example.test','https://user:pass@example.test','https://example.test/path','https://example.test:444','https://example.test?x=y','https://example.test/#a','']){
  assert.throws(()=>arenaSelfUrl(bad));
  await assert.rejects(submitArenaSelf(game,true,'fixture',fresh(),()=>assert.fail('network'),bad));
 }
 await assert.rejects(submitArenaSelf(game,false,'fixture',fresh(),()=>assert.fail('network'),origin));
});
test('arena rejects missing or foreign response URL and redirects before parsing',async()=>{
 for(const extra of [{url:''},{url:'https://hoopcheck.online/api/native2/arena-self-checkin'},{redirected:true}])await assert.rejects(readArenaSelfHistory('fixture',fresh(),async url=>response(url,history,{...extra,json:()=>assert.fail('parse')}),origin));
});
test('arena never upgrades attendance and rejects foreign game receipts',()=>{
 assert.throws(()=>parseSelfReceipt({...receipt,status:'verified'},game));assert.throws(()=>parseSelfReceipt({...receipt,gameId:owner},game));assert.throws(()=>parseSelfHistory({...history,attendance:[{...history.attendance[0],status:'verified'}]}));
});
const session=(id=owner,token='fixture')=>({data:{session:{user:{id},access_token:token}},error:null});
test('prediction operation is bound to exact initiating token through readback',async()=>{
 let reads=0;const value=await withGamePredictionSession(async()=>{reads++;return session()},owner,fresh(),async(token,verify)=>{assert.equal(token,'fixture');await verify();return 'saved';});assert.equal(value,'saved');assert.equal(reads,3);
});
test('prediction denies foreign owner before dispatch',async()=>{
 await assert.rejects(withGamePredictionSession(async()=>session(game),owner,fresh(),()=>assert.fail('dispatch')),/session changed/i);
});
test('prediction discards receipt after token or owner replacement',async()=>{
 for(const replacement of [session(owner,'new'),session(game)]){let reads=0;await assert.rejects(withGamePredictionSession(async()=>reads++===0?session():replacement,owner,fresh(),async()=>({saved:true})),/session changed/i);}
});
test('prediction re-verification prevents readback after session change',async()=>{
 let reads=0;await assert.rejects(withGamePredictionSession(async()=>reads++===0?session():session(owner,'new'),owner,fresh(),async(_,verify)=>{await verify();assert.fail('readback');}),/session changed/i);
});
test('prediction cancellation settles a stalled auth or operation',async()=>{
 for(const stage of ['auth','operation']){const c=new AbortController();let started;const entered=new Promise(r=>started=r);const stall=()=>{started();return new Promise(()=>{})};const p=withGamePredictionSession(stage==='auth'?stall:async()=>session(),owner,c.signal,stage==='operation'?stall:async()=>assert.fail('dispatch'));await entered;c.abort();await assert.rejects(p);}
});
test('prediction transport rejects URL mismatches before JSON and keeps no-store/redirect rules',async()=>{
 const url=origin+'/api/game-predictions?gameId='+game,init={headers:{Authorization:'Bearer fixture'},cache:'no-store',redirect:'error'};
 for(const extra of [{url:''},{url:url+'&bad=1'},{redirected:true}])await assert.rejects(gamePredictionTransport(async()=>response(url,{},extra))(url,init));
 const c=new AbortController();const r=await gamePredictionTransport(async(u,i)=>{assert.equal(i.signal,c.signal);assert.equal(i.cache,'no-store');assert.equal(i.redirect,'error');return response(u,{ok:true});},c.signal)(url,init);assert.deepEqual(await r.json(),{ok:true});
});

test("exact check-in readback validates no-record and recorded without relying on bounded history",async()=>{
 for(const status of ["self_reported","not_recorded"]){
  const request=async(url,init)=>{
   assert.equal(url,endpoint);
   assert.deepEqual(JSON.parse(init.body),{action:"status",gameId:game});
   assert.equal(init.headers.Authorization,"Bearer fixture");
   return response(url,{mode:"self_reported",gameId:game,status});
  };
  assert.equal(await readArenaSelfStatus(game,"fixture",fresh(),request,origin),status);
 }
 for(const value of [{...receipt,gameId:owner},{...receipt,status:"verified"},history]){
  await assert.rejects(readArenaSelfStatus(game,"fixture",fresh(),async url=>response(url,value),origin));
 }
});
