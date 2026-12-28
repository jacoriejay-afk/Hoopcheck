import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { compose, originalPath, fragmentPath } from './compose-v5-post-notification-review.mjs';
const read = p => readFileSync(fileURLToPath(new URL('../'+p, import.meta.url)), 'utf8');
const original=read(originalPath), fragment=read(fragmentPath), out=compose(original,fragment);
test('both inputs are sealed',()=>{
  assert.throws(()=>compose(original+' ',fragment),/fingerprint/);
  assert.throws(()=>compose(original,fragment+' '),/fingerprint/);
});
test('expected replacement worker and scheduler fingerprints',()=>{
  assert.match(out,/10995aee34cf78b7f7f7628e61d7ccd6/);
  assert.match(out,/7e2ab9ba705f5a5fc794cf2e375b7e6f/);
  assert.match(out,/c012ef661eee97c90a2259b0a55f3c3a/);
  assert.match(out,/16e462bd46a44b504dcbc621d326ffce/);
  assert.doesNotMatch(out,/c7c010e3e9d60b7d047be8c808906221|331d590b8d2f1a09b730acc77af018e5/);
});
test('one exact queue, direct ordinary worker only, no new artifacts',()=>{
  assert.match(out,/Exact one queued job required[\s\S]*notification_activity_owned\(p.owner_id\)[\s\S]*status:=hoopcheck_export_private\.work_one\(\)/);
  assert.doesNotMatch(out,/status:=public\.run_account_export_worker\(\)/);
  assert.match(out,/j\.row_count<>2/);
  assert.match(out,/j\.expires_at-j\.finished_at<interval '7 days'/);
});
test('runtime hold checks protect admission, cleanup remains byte-identical',()=>{
  const admission=out.slice(out.indexOf("IF p_action IN('reserve','bind','work')"),out.indexOf("IF p_action<>'abort'"));
  assert.match(admission,/v5_qualification_post_notification_ready\(\)/);
  assert.match(admission,/notification_config IN SHARE MODE NOWAIT/);
  const suffix=s=>s.slice(s.indexOf("IF p_action='finish' THEN"));
  assert.equal(suffix(out),suffix(original));
});
test('historical permit stays immutable, V9 and private group held, review rolls back',()=>{
  assert.match(out,/2f6f1704-589b-43bc-857b-05dd94b7ecf6/);
  assert.match(out,/h\.github_run=52136583568[\s\S]*h\.state='failed'/);
  assert.match(out,/signed_transport_accepted IS FALSE AND client_compatibility_accepted IS FALSE/);
  assert.match(out,/NOT has_function_privilege\('authenticated','public\.account_export_job_v9/);
  assert.match(out,/notification_config WHERE singleton AND enabled IS FALSE/);
  assert.match(out,/ROLLBACK;\n$/);
  assert.doesNotMatch(out,/^\s*COMMIT\s*;/mi);
});
