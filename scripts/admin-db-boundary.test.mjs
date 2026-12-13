import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
const sql=n=>read('supabase/candidates/admin_'+n+'_review_only.sql');
test('preference read and every mutation predicate require active session, staff and MFA',()=>{
 const s=sql('alert_preferences');
 const policies=s.split('CREATE POLICY ').slice(1);
 assert.equal(policies.length,3);
 for(const policy of policies){const predicates=policy.split(/(?:USING|WITH CHECK) \(/).slice(1);assert.ok(predicates.length>=1);for(const p of predicates){assert.match(p,/user_id = \(SELECT auth.uid\(\)\)/);assert.match(p,/is_current_user_admin_or_moderator\(\)/);assert.match(p,/confirm_active_account_session\(\)\) IS TRUE/);assert.match(p,/mfa_satisfied\(\)\) IS TRUE/);}}
});
for(const feature of ['announcement','runtime'])test(`${feature} owner policies and audit trigger reject inactive sessions without blocking public read`,()=>{
 const s=sql(feature+'_controls');
 for(const policy of s.split('CREATE POLICY ').slice(1).filter(p=>p.startsWith('hc_'+feature+'_owner'))){for(const p of policy.split(/(?:USING|WITH CHECK) \(\s*/).slice(1)){assert.match(p,/confirm_active_account_session\(\)\) IS TRUE/);assert.match(p,/auth.jwt\(\)->>'aal' = 'aal2'/);assert.match(p,/is_approved_claim_owner\(\)/);}}
 assert.match(s,/IF auth.uid\(\) IS NULL OR public.confirm_active_account_session\(\) IS DISTINCT FROM true/);
 assert.match(s,feature==='announcement'?/FOR SELECT TO anon, authenticated USING \(enabled\)/:/FOR SELECT TO anon, authenticated USING \(true\)/);
});
test('preference client fails closed on a changed bearer before returning or inserting',()=>{
 const s=read('lib/adminAlertPreferenceClient.ts');assert.match(s,/last.data.session.access_token !== token/);assert.equal(s.match(/await staffSession\(client,uid,signal\) !== header/g)?.length,3);
});
