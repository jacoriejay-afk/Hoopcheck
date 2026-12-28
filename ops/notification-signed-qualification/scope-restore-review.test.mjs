import test from 'node:test';
import assert from 'node:assert/strict';
import {composeScopeRestoreReview} from './scope-restore-review.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const manifest=()=>({project:'oibsppyngtbfaitlxlvl',permit:id(1),expiresAt:'2026-12-28T09:00:00.000Z',actors:['A','B','C'].map((slot,i)=>({slot,owner:id(i+2),session:id(i+5)})),notices:[{owner:id(3),id:id(8),target:id(9),type:'dm2_message'}]});
test('single rollback contains exact narrow grant and revoke, original legacy and isolation restoration, all policy pins',()=>{
 const s=composeScopeRestoreReview(manifest());
 assert.equal((s.match(/^BEGIN;$/gm)||[]).length,1);assert.equal((s.match(/^ROLLBACK;$/gm)||[]).length,1);assert.doesNotMatch(s,/^COMMIT;$/m);
 assert.match(s,/GRANT SELECT \(id,user_id,target_type,target_id,notification_type,title,body,read_at,created_at\), UPDATE \(read_at\)/);
 assert.match(s,/REVOKE SELECT \(id,user_id,target_type,target_id,notification_type,title,body,read_at,created_at\), UPDATE \(read_at\)/);
 assert.match(s,/public\.player_contact_messages m/);assert.match(s,/public\.player_contact_requests r/);
 assert.match(s,/20806592b9f909b544d2990c2aa09695/);assert.match(s,/fc86d64050e8ec5c2064d84aaea03d1e/);
 assert.match(s,/DROP POLICY notification_qualification_exact_fixture/);assert.match(s,/Original scope restoration did not match exact catalog/);
 assert.ok(s.indexOf('REVOKE SELECT')<s.indexOf('DROP POLICY notification_qualification_exact_fixture'));
 assert.doesNotMatch(s,/^DELETE FROM|^UPDATE .* SET .*enabled\s*=\s*true|REVOKE ALL/gim);
});
test('restore cannot be generated with incorrect project, C-owned notice, or unapproved target',()=>{
 for(const mutate of [v=>v.project='ucbdceaieyenljcwlhnj',v=>v.notices[0].owner=v.actors[2].owner,v=>v.notices[0].type='private_group_message']){
  const v=manifest();mutate(v);assert.throws(()=>composeScopeRestoreReview(v));
 }
});
