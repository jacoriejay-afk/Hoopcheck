// Test-only, source-only SQL generator. No networking, token minting, or live mode.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const types=new Map([['dm2_message','dm2_conversation'],['dm2_request','dm2_conversation'],['new_follower','follow_event'],['feed_post_check','feed_post'],['feed_post_comment','feed_post'],['feed_post_reply','feed_post']]);
const cols='id,user_id,target_type,target_id,notification_type,title,body,read_at,created_at';
const pins=[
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
const uuid=v=>{assert.equal(typeof v,'string');assert.match(v,UUID);return `'${v}'::uuid`;};
const literal=v=>`'${String(v).replaceAll("'","''")}'`;
const keys=(o,k)=>assert.deepEqual(Object.keys(o).sort(),k.slice().sort());
export function composeScopeReview(input){
 keys(input,['project','permit','expiresAt','actors','notices']);
 assert.equal(input.project,'oibsppyngtbfaitlxlvl');const permit=uuid(input.permit);
 assert.match(input.expiresAt,/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);assert.equal(new Date(input.expiresAt).toISOString(),input.expiresAt);
 const expiry=literal(input.expiresAt)+'::timestamptz';
 assert.equal(input.actors.length,3);const actors=input.actors.map(a=>{keys(a,['slot','owner','session']);assert.ok(['A','B','C'].includes(a.slot));uuid(a.owner);uuid(a.session);return a;});
 assert.equal(new Set(actors.map(a=>a.slot)).size,3);assert.equal(new Set(actors.map(a=>a.owner)).size,3);assert.equal(new Set(actors.map(a=>a.session)).size,3);
 assert.ok(Array.isArray(input.notices)&&input.notices.length>0&&input.notices.length<=24);
 const notices=input.notices.map(n=>{keys(n,['owner','id','target','type']);assert.ok(types.has(n.type));assert.ok(actors.some(a=>a.owner===n.owner&&a.slot!=='C'));uuid(n.id);uuid(n.target);return n;});
 assert.equal(new Set(notices.map(n=>n.id)).size,notices.length);
 const actorValues=actors.map(a=>`(${uuid(a.owner)},${uuid(a.session)},${literal(a.slot)})`).join(',\n');
 const pinValues=pins.map(p=>`(${p.map(literal).join(',')})`).join(',\n');
 const targetClause=n=>`(user_id=${uuid(n.owner)} AND id=${uuid(n.id)} AND target_id=${uuid(n.target)} AND notification_type=${literal(n.type)} AND target_type=${literal(types.get(n.type))})`;
 const rowScope=notices.map(targetClause).join(' OR\n ');
 const pairScope=actors.map(a=>`(auth.uid()=${uuid(a.owner)} AND auth.jwt()->>'session_id'=${literal(a.session)})`).join(' OR ');
 const fence=`(clock_timestamp()<${expiry} AND (${pairScope}) AND user_id=auth.uid() AND (${rowScope}))`;
 const legacy="(target_type='conversation' AND notification_type='chat_message')";
 return `-- REVIEW ONLY. Exact synthetic signed scope rehearsal; no commit or gate activation.\nBEGIN;\nSET LOCAL lock_timeout='4s';\nSET LOCAL statement_timeout='20s';\nLOCK TABLE public.notifications,hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_config,hoopcheck_push_private.group_config,hoopcheck_private_group.notification_config IN SHARE MODE;\nDO $entry$ BEGIN\n IF current_user<>'postgres' OR ${expiry}<=clock_timestamp() OR ${expiry}>clock_timestamp()+interval '15 minutes'\n OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.notifications'::regclass AND relrowsecurity AND relowner='postgres'::regrole AND relacl::text='{postgres=arwdDxtm/postgres}')\n OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid='public.notifications'::regclass AND a.attnum>0 AND NOT a.attisdropped AND a.attacl IS NOT NULL)\n OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='notifications')<>11\n OR EXISTS(SELECT FROM (VALUES ${pinValues}) p(n,m,c,h) WHERE NOT EXISTS(SELECT FROM pg_policies x WHERE x.schemaname='public' AND x.tablename='notifications' AND x.policyname=p.n AND x.permissive=p.m AND x.cmd=p.c AND x.roles=ARRAY['authenticated'::name] AND md5(coalesce(x.qual,'')||coalesce(x.with_check,''))=p.h))\n OR EXISTS(SELECT FROM public.notifications WHERE (${rowScope}) IS NOT TRUE)\n OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>now())\n OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND worker_enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_app_review_private.settings WHERE singleton AND enabled IS FALSE)
 OR EXISTS(SELECT FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT FROM hoopcheck_app_review_private.apple_operations)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND enabled IS FALSE)\n OR NOT EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)\n OR NOT EXISTS(SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND enabled IS FALSE)\n OR NOT EXISTS(SELECT FROM hoopcheck_push_private.dm2_config WHERE singleton AND enabled IS FALSE)\n OR NOT EXISTS(SELECT FROM hoop_dm_private.notice_config WHERE singleton AND enabled IS FALSE)\n OR NOT EXISTS(SELECT FROM hoopcheck_follow_alert_private.config WHERE singleton AND enabled IS FALSE)\n OR NOT EXISTS(SELECT FROM hoopfeed_check_alert_private.config WHERE singleton AND enabled IS FALSE)\n OR NOT EXISTS(SELECT FROM hoopfeed_text_receipt_private.policy WHERE singleton AND enabled IS FALSE)\n OR NOT EXISTS(SELECT FROM hoopfeed_comment_alert_private.config WHERE singleton AND NOT comment_enabled AND NOT reply_enabled)\n OR EXISTS(SELECT FROM (VALUES ${actorValues}) a(owner_id,session_id,slot) WHERE NOT EXISTS(SELECT FROM auth.users u JOIN auth.sessions s ON s.user_id=u.id AND s.id=a.session_id JOIN public.profiles pr ON pr.id=u.id AND pr.is_adult IS TRUE AND pr.moderation_status='normal' WHERE u.id=a.owner_id AND s.aal::text='aal2' AND (s.not_after IS NULL OR s.not_after>clock_timestamp()) AND u.email_confirmed_at IS NOT NULL AND u.raw_app_meta_data->>'hc_notification_fixture_permit'=${permit}::text AND u.raw_app_meta_data->>'hc_notification_fixture_slot'=a.slot) OR EXISTS(SELECT FROM auth.sessions s WHERE s.user_id=a.owner_id AND s.id<>a.session_id) OR EXISTS(SELECT FROM public.admin_roles r WHERE r.user_id=a.owner_id) OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=a.owner_id))\n THEN RAISE EXCEPTION 'Exact signed notification fixture preimage unavailable'; END IF;\nEND $entry$;\n-- The original legacy branch remains in the isolation policy, but a separate\n-- restrictive fixture fence denies it throughout this nonlegacy test. Remove\n-- inaccessible legacy table references temporarily; do NOT claim legacy coverage.\nCREATE POLICY notification_qualification_exact_fixture ON public.notifications AS RESTRICTIVE FOR ALL TO authenticated USING (${fence}) WITH CHECK (${fence});\nALTER POLICY isolated_conversation_only ON public.notifications USING (${legacy} OR ${fence}) WITH CHECK (${legacy} OR ${fence});\nALTER POLICY hoopchat_notification_visibility ON public.notifications USING (target_type<>'conversation') WITH CHECK (target_type<>'conversation');\nGRANT SELECT (${cols}), UPDATE (read_at) ON public.notifications TO authenticated;\nDO $post$ BEGIN\n IF has_table_privilege('authenticated','public.notifications','SELECT') OR has_table_privilege('authenticated','public.notifications','UPDATE') OR has_table_privilege('authenticated','public.notifications','INSERT') OR has_table_privilege('authenticated','public.notifications','DELETE') OR has_table_privilege('anon','public.notifications','SELECT')\n OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='notifications')<>12\n OR EXISTS(SELECT FROM (VALUES ${pinValues}) p(n,m,c,h) WHERE p.n NOT IN ('isolated_conversation_only','hoopchat_notification_visibility') AND NOT EXISTS(SELECT FROM pg_policies x WHERE x.schemaname='public' AND x.tablename='notifications' AND x.policyname=p.n AND x.permissive=p.m AND x.cmd=p.c AND x.roles=ARRAY['authenticated'::name] AND md5(coalesce(x.qual,'')||coalesce(x.with_check,''))=p.h))\n OR EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid='public.notifications'::regclass AND a.attnum>0 AND NOT a.attisdropped AND (has_column_privilege('authenticated',a.attrelid,a.attnum,'SELECT') IS DISTINCT FROM (a.attname=ANY(string_to_array('${cols}',','))) OR has_column_privilege('authenticated',a.attrelid,a.attnum,'UPDATE') IS DISTINCT FROM (a.attname='read_at')))\n THEN RAISE EXCEPTION 'Signed fixture privilege parity failed'; END IF;\nEND $post$;\nROLLBACK;\n`;
}
if (process.argv[1]?.endsWith('/scope-review.mjs')) {
 assert.equal(process.argv.length,4);assert.equal(process.argv[2],'--print-review-only');
 process.stdout.write(composeScopeReview(JSON.parse(readFileSync(process.argv[3],'utf8'))));
}
