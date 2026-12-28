import test from 'node:test';
import assert from 'node:assert/strict';
import {composeScopeReview} from './scope-review.mjs';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const input=()=>({project:'oibsppyngtbfaitlxlvl',permit:id(1),expiresAt:'2026-12-28T09:00:00.000Z',actors:['A','B','C'].map((slot,i)=>({slot,owner:id(i+2),session:id(i+5)})),notices:[{owner:id(3),id:id(8),target:id(9),type:'dm2_message'},{owner:id(2),id:id(10),target:id(11),type:'new_follower'}]});
test('scope is rollback only, no provider or enable command, exact column ACL, legacy source denial',()=>{
 const s=composeScopeReview(input());
 assert.equal((s.match(/^BEGIN;$/gm)||[]).length,1);assert.equal((s.match(/^ROLLBACK;$/gm)||[]).length,1);
 assert.doesNotMatch(s,/^COMMIT;|GRANT ALL|GRANT SELECT ON|GRANT INSERT|UPDATE .* SET .*enabled\s*=\s*true/gim);
 assert.match(s,/AS RESTRICTIVE FOR ALL TO authenticated/);
 assert.match(s,/GRANT SELECT \(id,user_id,target_type,target_id,notification_type,title,body,read_at,created_at\), UPDATE \(read_at\)/);
 assert.match(s,/ALTER POLICY hoopchat_notification_visibility .*target_type<>'conversation'/);
 assert.match(s,/auth\.jwt\(\)->>'session_id'/);assert.match(s,/clock_timestamp\(\)</);
 assert.match(s,/s\.aal::text='aal2'/);assert.match(s,/hc_notification_fixture_permit/);
 assert.match(s,/fc86d64050e8ec5c2064d84aaea03d1e/);
});
test('reject unauthorized project, missing actor, duplicates, outsider rows, malformed inputs and group category',()=>{
 const cases=[
 x=>x.project='ucbdceaieyenljcwlhnj',
 x=>x.actors.pop(),
 x=>x.actors[1].owner=x.actors[0].owner,
 x=>x.actors[1].session=x.actors[0].session,
 x=>x.actors[1].slot='A',
 x=>x.notices[0].owner=x.actors[2].owner,
 x=>x.notices[0].type='private_group_message',
 x=>x.notices[0].type='chat_message',
 x=>x.notices[0].id="'; COMMIT; --",
 x=>x.notices[0].type='unknown',
 x=>x.notices[1].id=x.notices[0].id,
 x=>x.expiresAt='not a timestamp',
 x=>x.unknown='x',
 x=>x.notices=[]
 ];
 for(const change of cases){const v=input();change(v);assert.throws(()=>composeScopeReview(v));}
});
test('all approved nonlegacy pairs are exact and never grant legacy or group access',()=>{
 const types=['dm2_request','dm2_message','new_follower','feed_post_check','feed_post_comment','feed_post_reply'];
 const v=input();v.notices=types.map((type,i)=>({owner:id(3),id:id(i+20),target:id(i+30),type}));
 const s=composeScopeReview(v);for(const type of types) assert.ok(s.includes("notification_type='"+type+"'"));
 assert.doesNotMatch(s,/notification_type='private_group_message'/);
});
