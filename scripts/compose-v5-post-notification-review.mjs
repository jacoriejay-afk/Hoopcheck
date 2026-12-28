// Review artifact composer only. Never connects to a database or runs SQL.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const originalPath = "supabase/candidates/account_export_v5_signed_qualification_recovery_review_only.sql";
export const fragmentPath = "supabase/candidates/account_export_v5_post_notification_guard_fragment.sql";
export const expectedOriginal = 'fcc8b4c79485ab0efd63f8d6122f803cb28afda2d1b8693c2eb0c8e9005e8eb1';
export const expectedFragment = '673808aee1ee4cbac97a9d49f78457684873a2bc029179254c6e261598fe61dd';
const sha = s => createHash('sha256').update(s).digest('hex');
const locks = "LOCK TABLE hoopcheck_export_private.comment_v9_release_policy,\n  hoopcheck_export_private.comment_v9_worker_policy,\n  hoopcheck_export_private.comment_v9_legacy_media_policy,\n  hoopcheck_export_private.inline_comment_policy,\n  hoopcheck_export_private.media_policy,\n  hoopcheck_push_private.group_config,hoopcheck_private_group.notification_config IN SHARE MODE NOWAIT;";
function once(s, from, to) {
  if (s.split(from).length !== 2) throw new Error('Unexpected review source: '+from);
  return s.replace(from, () => to);
}
export function compose(original, fragment) {
  if (sha(original) !== expectedOriginal || sha(fragment) !== expectedFragment) throw new Error('Sealed source fingerprint mismatch');
  let out = original;
  out = once(out, 'DO $pre$ BEGIN\n IF NOT EXISTS', locks+'\n'+fragment+'\nDO $pre$ BEGIN\n IF current_user <> \'postgres\' OR NOT EXISTS');
  out = once(out, "OR md5((SELECT prosrc FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one()'))) IS DISTINCT FROM 'c7c010e3e9d60b7d047be8c808906221'", 'OR NOT coalesce(hoopcheck_export_private.v5_qualification_post_notification_ready(),false)');
  out = once(out, "'331d590b8d2f1a09b730acc77af018e5'", "'16e462bd46a44b504dcbc621d326ffce'");
  out = once(out, 'LOCK TABLE cron.job IN ACCESS SHARE MODE NOWAIT;\n  IF NOT EXISTS', 'LOCK TABLE cron.job IN ACCESS SHARE MODE NOWAIT;\n  '+locks+'\n  IF NOT coalesce(hoopcheck_export_private.v5_qualification_post_notification_ready(),false) OR NOT EXISTS');
  out = once(out, 'status:=public.run_account_export_worker();', "IF EXISTS(SELECT FROM hoopcheck_export_private.notification_activity_owned(p.owner_id)) THEN RAISE EXCEPTION 'Unexpected synthetic notification export records'; END IF;\n  -- The exact one-job guard above fences the ordinary worker; do not invoke the scheduler or its unrelated receipt pruning.\n  status:=hoopcheck_export_private.work_one();");
  if (!out.endsWith('ROLLBACK;\n') || /^\s*COMMIT\s*;/mi.test(out)) throw new Error('Review output must roll back');
  return '-- POST-NOTIFICATION REVIEW ONLY. Do not install until the independent Test baseline and exclusive lane are verified.\n'+out;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../', import.meta.url));
  process.stdout.write(compose(readFileSync(resolve(root,originalPath),'utf8'), readFileSync(resolve(root,fragmentPath),'utf8')));
}
