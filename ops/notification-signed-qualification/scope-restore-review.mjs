// Source-only exact setup/restore rollback composer. Never connects to a database.
import assert from 'node:assert/strict';
import { composeScopeReview } from './scope-review.mjs';
const original = [
  {
    "policyname": "hoopchat_notification_visibility",
    "qual": "((target_type <> 'conversation'::text) OR ((user_id = ( SELECT auth.uid() AS uid)) AND ( SELECT confirm_active_account_session() AS confirm_active_account_session) AND ( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied) AND (EXISTS ( SELECT\n   FROM (player_contact_messages m\n     JOIN player_contact_requests r ON ((r.id = m.request_id)))\n  WHERE ((m.id = notifications.id) AND (m.request_id = notifications.target_id) AND (m.sender_id <> notifications.user_id) AND (r.status = 'accepted'::text) AND ((notifications.user_id = r.requester_id) OR (notifications.user_id = r.player_id)))))))",
    "with_check": "((target_type <> 'conversation'::text) OR ((user_id = ( SELECT auth.uid() AS uid)) AND ( SELECT confirm_active_account_session() AS confirm_active_account_session) AND ( SELECT hoopcheck_security.mfa_satisfied() AS mfa_satisfied) AND (EXISTS ( SELECT\n   FROM (player_contact_messages m\n     JOIN player_contact_requests r ON ((r.id = m.request_id)))\n  WHERE ((m.id = notifications.id) AND (m.request_id = notifications.target_id) AND (m.sender_id <> notifications.user_id) AND (r.status = 'accepted'::text) AND ((notifications.user_id = r.requester_id) OR (notifications.user_id = r.player_id)))))))",
    "digest": "20806592b9f909b544d2990c2aa09695"
  },
  {
    "policyname": "isolated_conversation_only",
    "qual": "((target_type = 'conversation'::text) AND (notification_type = 'chat_message'::text))",
    "with_check": "((target_type = 'conversation'::text) AND (notification_type = 'chat_message'::text))",
    "digest": "fc86d64050e8ec5c2064d84aaea03d1e"
  }
];
const originalPins = [
 ['hoop_dm_notice_recipient','RESTRICTIVE','ALL','54cdd9dcb8aa13faf04c7c38b11eb999'],
 ['hoopchat_notification_visibility','RESTRICTIVE','ALL','20806592b9f909b544d2990c2aa09695'],
 ['hoopcheck_deletion_freeze','RESTRICTIVE','ALL','85eb96461b5bafa26751b073dc664ebb'],
 ['hoopcheck_follow_alert_recipient_only','RESTRICTIVE','ALL','857aa7d961ea79dea1ab5288045ace3d'],
 ['hoopcheck_opted_in_mfa','RESTRICTIVE','ALL','4467bc05e37b0cca84dd502eb12e01c5'],
 ['hoopfeed_check_alert_recipient','RESTRICTIVE','ALL','8e2e07450192a4160408c28eab2bc911'],
 ['hoopfeed_comment_alert_recipient','RESTRICTIVE','ALL','2c4bb3ba364fd2b84189cc2289719921'],
 ['isolated_conversation_only','RESTRICTIVE','ALL','fc86d64050e8ec5c2064d84aaea03d1e'],
 ['notifications_select_own','PERMISSIVE','SELECT','ff452c766f1dd1d84c376129b36406c1'],
 ['notifications_update_own','PERMISSIVE','UPDATE','87d8cade3ee0570b6011de4891c3b477'],
 ['private_group_notice_guard','RESTRICTIVE','ALL','06eb2fb9b118250d514303acbe1e6464']
];
export function composeScopeRestoreReview(manifest) {
 const setup=composeScopeReview(manifest);
 assert.equal((setup.match(/^BEGIN;$/gm)||[]).length,1);
 assert.equal((setup.match(/^ROLLBACK;$/gm)||[]).length,1);
 assert.ok(setup.endsWith('ROLLBACK;\n'));assert.doesNotMatch(setup,/^COMMIT;$/m);
 const values=originalPins.map(row=>'('+row.map(v=>"'"+v+"'").join(',')+')').join(',\n');
 // Restoration is part of the SAME rollback transaction. This is not a
 // standalone recovery operation; a future durable ledger must authorize that.
 const qualify=s=>s.replace('FROM (player_contact_messages m','FROM (public.player_contact_messages m').replace('JOIN player_contact_requests r','JOIN public.player_contact_requests r').replace('SELECT confirm_active_account_session()','SELECT public.confirm_active_account_session()');
 const restore=original.map(p=>'ALTER POLICY '+p.policyname+' ON public.notifications USING ('+qualify(p.qual)+') WITH CHECK ('+qualify(p.with_check)+');').join('\n');
 return setup.slice(0,-'ROLLBACK;\n'.length)+
 `-- Exact same-transaction scope restoration rehearsal; no actor or data cleanup.
 DO $restore_entry$ BEGIN
 IF NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.dm2_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications' AND policyname='notification_qualification_exact_fixture' AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name])
 THEN RAISE EXCEPTION 'Exact restore rehearsal state unavailable'; END IF;
 END $restore_entry$;
 REVOKE SELECT (id,user_id,target_type,target_id,notification_type,title,body,read_at,created_at), UPDATE (read_at) ON public.notifications FROM authenticated;
 ${restore}
 DROP POLICY notification_qualification_exact_fixture ON public.notifications;
 DO $restored$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_class WHERE oid='public.notifications'::regclass AND relrowsecurity AND relowner='postgres'::regrole AND relacl::text='{postgres=arwdDxtm/postgres}')
 OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid='public.notifications'::regclass AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL)
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='notifications')<>11
 OR EXISTS(SELECT FROM (VALUES ${values}) p(n,m,c,h) WHERE NOT EXISTS(SELECT FROM pg_policies x WHERE x.schemaname='public' AND x.tablename='notifications' AND x.policyname=p.n AND x.permissive=p.m AND x.cmd=p.c AND x.roles=ARRAY['authenticated'::name] AND md5(coalesce(x.qual,'')||coalesce(x.with_check,''))=p.h))
 OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid='public.notifications'::regclass AND a.attnum>0 AND NOT a.attisdropped AND (has_column_privilege('authenticated',a.attrelid,a.attnum,'SELECT') OR has_column_privilege('authenticated',a.attrelid,a.attnum,'UPDATE')))
 THEN RAISE EXCEPTION 'Original scope restoration did not match exact catalog'; END IF;
 END $restored$;
 ROLLBACK;
 `.split('\n').map(line=>line.startsWith(' ')?line.slice(1):line).join('\n');
}
