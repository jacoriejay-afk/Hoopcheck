import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanupWithdrawnFeedObject} from '../lib/server/hoopfeed-media-cleanup-core.mjs';
const id='11111111-2222-4333-8444-555555555551', objectId='11111111-2222-4333-8444-555555555552',fence='11111111-2222-4333-8444-555555555553';
const path=id+'/11111111-2222-4333-8444-555555555554.mp4';
const proof={bucket:'hoopfeed-private-videos',path,ownerId:id,objectId,version:'synthetic-v1',fence,state:'claimed',capturedAt:'2020-01-01T00:00:00Z',notBefore:'2020-01-01T03:00:00Z'};
const exact={state:'present',bucket:proof.bucket,path,objectId,version:proof.version};
function fixture({observed=exact,lost=false,verify=true,issued=false,mark=true,remain=false}={}){
 let removes=0,marks=0,receipts=0;let current=observed;let isIssued=issued;
 const guards={verify:async()=>verify,inspect:async()=>current,markIssued:async()=>{marks++;if(isIssued||!mark)return false;isIssued=true;return true;},recordAbsent:async()=>{receipts++;return true;}};
 const storage={remove:async p=>{assert.deepEqual(p,[path]);assert.equal(isIssued,true);removes++;if(!remain)current={state:'absent_confirmed'};if(lost)throw Error('network');return {error:null};}};
 return {guards,storage,counts:()=>({removes,marks,receipts})};
}
async function run(f,patch={}){return cleanupWithdrawnFeedObject({enabled:true,proof,...f,...patch});}
test('off does not touch providers',async()=>{const f=fixture();assert.equal(await run(f,{enabled:false}),'disabled');assert.deepEqual(f.counts(),{removes:0,marks:0,receipts:0});});
test('exact claimed object removes once then confirms absence',async()=>{const f=fixture();assert.equal(await run(f),'confirmed');assert.deepEqual(f.counts(),{removes:1,marks:1,receipts:1});});
test('lost response reconciles absent without a repeated remove',async()=>{const f=fixture({lost:true});assert.equal(await run(f),'confirmed');assert.equal(await run(f,{proof:{...proof,state:'issued'}}),'confirmed');assert.deepEqual(f.counts(),{removes:1,marks:1,receipts:2});});
test('issued but object still present is held',async()=>{const f=fixture({issued:true});assert.equal(await run(f,{proof:{...proof,state:'issued'}}),'reconciliation_required');assert.deepEqual(f.counts(),{removes:0,marks:0,receipts:0});});
test('lost response with bytes remaining is held and not retried',async()=>{const f=fixture({lost:true,remain:true});assert.equal(await run(f),'reconciliation_required');assert.equal(await run(f,{proof:{...proof,state:'issued'}}),'reconciliation_required');assert.deepEqual(f.counts(),{removes:1,marks:1,receipts:0});});
test('different version or identity and ambiguous inventory never remove',async()=>{for(const observed of [{...exact,version:'v2'},{...exact,objectId:id},{state:'unknown'}]){const f=fixture({observed});assert.equal(await run(f),'reconciliation_required');assert.deepEqual(f.counts(),{removes:0,marks:0,receipts:0});}});
test('absence before delete needs receipt only',async()=>{const f=fixture({observed:{state:'absent_confirmed'}});assert.equal(await run(f),'confirmed');assert.deepEqual(f.counts(),{removes:0,marks:0,receipts:1});});
test('rejected ownership, shared refs or account-deletion fence never remove',async()=>{const f=fixture({verify:false});await assert.rejects(run(f));assert.deepEqual(f.counts(),{removes:0,marks:0,receipts:0});});
test('no versioned-Reel or public/legacy/foreign media paths allowed',async()=>{for(const bad of [{bucket:'feed-videos'},{bucket:'hoopreels-private-drafts'},{path:'story-processed/'+path},{ownerId:objectId}]){const f=fixture();await assert.rejects(run(f,{proof:{...proof,...bad}}));assert.deepEqual(f.counts(),{removes:0,marks:0,receipts:0});}});
test('unexpired token grace or short hold rejected',async()=>{for(const bad of [{notBefore:'2020-01-01T02:00:00Z'},{capturedAt:'2099-01-01T00:00:00Z',notBefore:'2099-01-01T03:00:00Z'}]){const f=fixture();await assert.rejects(run(f,{proof:{...proof,...bad}}));assert.equal(f.counts().removes,0);}});
test('uncertain durable dispatch never reaches provider',async()=>{const f=fixture({mark:false});assert.equal(await run(f),'reconciliation_required');assert.deepEqual(f.counts(),{removes:0,marks:1,receipts:0});});

test('after issue, changed identity or absence never dispatches',async()=>{
 for(const [observed,expected,receipts] of [[{...exact,version:'changed'},'reconciliation_required',0],[{state:'absent_confirmed'},'confirmed',1]]){
  const f=fixture(); let calls=0;
  f.guards.inspect=async()=>++calls===1?exact:observed;
  assert.equal(await run(f),expected);assert.deepEqual(f.counts(),{removes:0,marks:1,receipts});
 }
});
