import test from 'node:test';
import assert from 'node:assert/strict';
import {createShareHost} from './shareHostPolicy.ts';
const now = 1_800_000_000_000;
const ready = {enabled:true,owner:'fixture-a',session:'session-a',ready:true,unlocked:true,mfaVerified:true,foreground:true};
const receipt = (path='/teams',createdAt=now) => ({path,createdAt});
test('every host gate is required before reading a pending receipt',async()=>{
 for(const bad of [{enabled:false},{owner:null},{session:null},{ready:false},{unlocked:false},{mfaVerified:false},{foreground:false}]) {
  const host=createShareHost(); host.update({...ready,...bad});
  let calls=0; assert.equal(await host.receive(async()=>{calls++;return receipt();},()=>now),null); assert.equal(calls,0);
 }
});
test('explicit one-time confirmation, no duplicate receipt while previewed',async()=>{
 const h=createShareHost();h.update(ready);
 assert.equal(h.confirm(now),null);
 assert.equal(await h.receive(async()=>receipt('/womens'),()=>now),'/womens');
 assert.equal(await h.receive(async()=>{throw Error('unexpected');},()=>now),null);
 assert.equal(h.confirm(now),'/womens');assert.equal(h.confirm(now),null);
});
test('strict path and timestamp validation',async()=>{
 const h=createShareHost();h.update(ready);
 for(const raw of [null,'/teams',receipt('/account'),receipt('https://hoopcheck.online/teams'),receipt('/teams',NaN),receipt('/teams',now+1),receipt('/teams',now-600000)]) assert.equal(await h.receive(async()=>raw,()=>now),null);
 assert.equal(await h.receive(async()=>receipt('/leagues',now-599999),()=>now),'/leagues');assert.equal(h.confirm(now+1),null);
});
test('session/account change during native read invalidates stale result and serializes reads',async()=>{
 const h=createShareHost();h.update(ready);let resolve;
 const pending=h.receive(()=>new Promise(r=>resolve=r),()=>now);
 h.update({...ready,owner:'fixture-b',session:'session-b'});
 assert.equal(await h.receive(async()=>receipt(),()=>now),null);
 resolve(receipt());assert.equal(await pending,null);assert.equal(h.confirm(now),null);
 assert.equal(await h.receive(async()=>receipt('/leagues'),()=>now),'/leagues');
});
test('lock, background, reauthentication, disable and discard invalidate previews',async()=>{
 for(const bad of [{unlocked:false},{foreground:false},{session:'session-new'},{owner:'fixture-b'},{mfaVerified:false},{enabled:false}]){
  const h=createShareHost();h.update(ready);await h.receive(async()=>receipt(),()=>now);h.update({...ready,...bad});h.update(ready);assert.equal(h.confirm(now),null);
 }
 const h=createShareHost();h.update(ready);await h.receive(async()=>receipt(),()=>now);h.discard();assert.equal(h.confirm(now),null);
});
test('native failure releases busy state; identical gate update does not discard',async()=>{
 const h=createShareHost();h.update(ready);assert.equal(await h.receive(async()=>{throw Error('fixture');},()=>now),null);assert.equal(await h.receive(async()=>receipt(),()=>now),'/teams');h.update({...ready});assert.equal(h.confirm(now),'/teams');
});
