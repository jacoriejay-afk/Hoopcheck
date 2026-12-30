// No database, provider, or protected environment. Exercise the state-machine
// safety edges of the concrete restore adapter, not PostgreSQL acceptance.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createDormantRestoration} from './dormant-restore.mjs';
const sha=s=>createHash('sha256').update(s).digest('hex');
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
function setup({stage='armed',drift=false,registryDrift=false,dropFailed=false}={}){
 const manifest={owner:id(1),observer:id(2),peer:id(2),club:id(3),review:id(4),post:id(5)};
 const identity={project:'oibsppyngtbfaitlxlvl',sqlBlob:'7759e322cd5664921f5023abc9e3af6aa402cba7',permit:id(7),run:'123',revision:'a'.repeat(40),environmentId:'32702899597',expiresAt:'2026-12-30T20:40:00.000Z',manifestSha256:sha(JSON.stringify(Object.fromEntries(Object.entries(manifest).sort(([a],[b])=>a.localeCompare(b)))))};
 // Correct private ledger shape. Fake catalog strings are explicitly not proof.
 const row={...identity,stage,oneUseBurned:true,restorationMode:'dormant_exact_cohort',restorationReviewed:true,ownerApprovedDormant:true,restorationSha256:sha('restore'),ordinaryBeforeSha256:sha('before'),registryBeforeSha256:sha('empty'),ordinaryArmedSha256:sha('armed'),registryArmedSha256:sha('retained'),generation:'gen_123456789012345',reviewerSession:id(6),manifest};
 const state={enabled:stage==='armed',lease:stage==='armed',scope:stage==='armed',history:stage==='armed',calls:[]};
 const ledger={
  async lockExact(){return {...row}},
  async markDark(){row.stage='darkened';state.calls.push('darkened');return true},
  async sealRestored(tx,i,kind){row.stage='restored';row.restoredKind=kind;state.calls.push('sealed');return true}
 };
 const db={async begin(fn){
  const previous={enabled:state.enabled,lease:state.lease,scope:state.scope,stage:row.stage,restoredKind:row.restoredKind};
  const tx={async unsafe(sql){state.calls.push(sql);
   if(sql.includes('pg_control_system()'))return [{ok:true}];
   if(sql.includes('jsonb_build_object(')&&sql.includes('AS registry'))return [{ordinary:state.scope?(drift?'drift':'armed'):'before',registry:state.history?'retained':'empty',hook:state.scope?'new':'8da58c8031c69fbb733eb2d804921bb0',home_rpc:state.scope,home_role:state.scope}];
   if(sql.includes('WITH expected(kind,resource_id,resource_owner)'))return [{ok:!registryDrift}];
   if(sql.includes('AS ok'))return [{ok:true}];
   if(sql.startsWith('UPDATE hoopcheck_app_review_private.settings'))state.enabled=false;
   if(sql.startsWith('UPDATE hoopcheck_app_review_private.sessions'))state.lease=false;
   if(sql.startsWith('DROP ROLE')){if(dropFailed)throw Error('unexpected dependency');state.scope=false;}
   if(sql.includes('pg_stat_activity'))return [{n:0}];
   return [];
  }};
  try{return await fn(tx)}catch(e){Object.assign(state,{enabled:previous.enabled,lease:previous.lease,scope:previous.scope});row.stage=previous.stage;row.restoredKind=previous.restoredKind;throw e;}
 }};
 return {adapter:createDormantRestoration({db,ledger}),identity,sha:row.restorationSha256,state,row};
}
test('restore exact armed scope, keep history, and verify independently',async()=>{
 const x=setup();const r=await x.adapter.restoreOrReconcile(x.identity,{restorationSha256:x.sha});assert.equal(r.state,'restored');assert.equal(x.state.enabled,false);assert.equal(x.state.lease,false);assert.equal(x.state.scope,false);assert.equal(x.state.history,true);
 assert.equal((await x.adapter.inspectRestoration(x.identity,{restorationSha256:x.sha})).catalogVerified,true);
 assert.ok(x.state.calls.indexOf('darkened')<x.state.calls.findIndex(s=>s.startsWith('DROP ROLE')));
 assert.ok(!x.state.calls.some(s=>/^DELETE |^TRUNCATE |DISABLE TRIGGER/i.test(s)));
});
test('catalog drift keeps access dark and performs no DDL cleanup',async()=>{
 const x=setup({drift:true});await assert.rejects(x.adapter.restoreOrReconcile(x.identity,{restorationSha256:x.sha}));assert.equal(x.state.enabled,false);assert.equal(x.state.lease,false);assert.equal(x.row.stage,'darkened');assert.ok(!x.state.calls.some(s=>s.startsWith('DROP ')));
});
test('unexpected registry rows cannot roll back the emergency darkening',async()=>{
 const x=setup({registryDrift:true});await assert.rejects(x.adapter.restoreOrReconcile(x.identity,{restorationSha256:x.sha}));assert.equal(x.state.enabled,false);assert.equal(x.state.lease,false);assert.equal(x.row.stage,'darkened');assert.ok(!x.state.calls.some(s=>s.startsWith('DROP ')));
 assert.equal(x.state.calls.filter(s=>s.startsWith('UPDATE hoopcheck_app_review_private.sessions')).length,1);
});
test('DDL dependency failure cannot undo independently committed darkening',async()=>{
 const x=setup({dropFailed:true});await assert.rejects(x.adapter.restoreOrReconcile(x.identity,{restorationSha256:x.sha}));assert.equal(x.state.enabled,false);assert.equal(x.state.lease,false);assert.equal(x.state.scope,true);assert.equal(x.row.stage,'darkened');
});
test('reserved but unarmed closes only permit without registry change',async()=>{
 const x=setup({stage:'reserved'});assert.equal((await x.adapter.restoreOrReconcile(x.identity,{restorationSha256:x.sha})).state,'restored');assert.equal(x.row.restoredKind,'no_arm');assert.ok(!x.state.calls.some(s=>/^UPDATE |^DROP /i.test(s)));assert.equal(x.state.history,false);
});
