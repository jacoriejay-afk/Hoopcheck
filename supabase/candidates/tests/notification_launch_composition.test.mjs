// One additional disposable PostgreSQL 17 test in the existing private-chat
// offline acceptance workflow. Never imports clients, credentials or providers.
// The published generator and original reviewed candidate bytes are the inputs.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const sha=s=>createHash("sha256").update(s).digest("hex");
const generator=fileURLToPath(new URL("../../../scripts/compose-notification-launch-review.mjs",import.meta.url));
function generate(){
 const r=spawnSync(process.execPath,[generator,"--print-review-only"],{encoding:"utf8",timeout:10000,maxBuffer:2*1024*1024});
 assert.equal(r.status,0,r.stderr||String(r.error));
 return r.stdout;
}
function unwrap(sql){
 assert.equal((sql.match(/^BEGIN;$/gm)||[]).length,1);
 assert.match(sql,/(?:ROLLBACK|COMMIT);\s*$/);
 return sql.replace(/^BEGIN;\s*$/m,"").replace(/(?:ROLLBACK|COMMIT);\s*$/,"");
}
// Only the synthetic actor/peer and six deletion/export stubs in this fixture
// differ from the production body digests. The exact Feed helper and push
// definitions, all ACL/FK/policy and staged CHECK guards remain untouched.
function reviewedInFixture(sql){
 const pairs=[
 ["hoop_dm_private.actor()","87f93b2213e75504f5ddbe3924f56586"],
 ["hoop_dm_private.peer(uuid,uuid,boolean)","5687b78b297d93f10196c25e33db36c5"],
 ["hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid)","02f235f4ed732a718aa04e328bd79a83"],
 ["hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean)","4997f6f30d83a9471ab9b931dfadb4c8"],
 ["hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)","61b4b208c031433e936df39b131c3ab8"],
 ["hoopcheck_export_private.work_one()","253468c3fe889dc23b06f3e03936e3c6"],
 ["hoopcheck_export_private.work_one_comment_v9()","8bdec4de45461dfae6fcab5ec6f3455a"],
 ["hoop_dm_private.prepare_reviewed_erasure(uuid)","22213846e9eec9c1f50b17601ef54d83"]];
 assert.ok(!sql.includes("$composition_fixture$"));
 let expr="$composition_fixture$"+unwrap(sql)+"$composition_fixture$";
 for(const [reg,digest] of pairs){
  assert.equal(sql.split(digest).length,2,"unexpected synthetic digest multiplicity");
  expr="replace("+expr+",'"+digest+"',(select md5(prosrc) from pg_proc where oid='"+reg+"'::regprocedure))";
 }
 return "SELECT "+expr+"\n\\gexec\n";
}
const feedSetup = String.raw`
ALTER ROLE service_role BYPASSRLS;
CREATE SCHEMA private;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('app.fixture.jwt',true),''),'{}')::jsonb $$;
ALTER TABLE auth.users ADD COLUMN role text DEFAULT 'authenticated', ADD COLUMN is_anonymous boolean DEFAULT false;
CREATE TABLE auth.mfa_factors(user_id uuid,status text);
ALTER TABLE public.profiles ADD COLUMN account_type text DEFAULT 'player',ADD COLUMN moderation_status text DEFAULT 'normal',ADD COLUMN is_adult boolean DEFAULT true,ADD COLUMN profile_visibility text DEFAULT 'public',ADD COLUMN notification_preferences jsonb DEFAULT '{"hoopfeed_activity":true}';
CREATE TABLE public.admin_roles(user_id uuid,role text);
CREATE TABLE public.membership_authorizations(user_id uuid,plan text,status text,access_status text,current_period_end timestamptz);
CREATE TABLE public.follow_relationships(follower_id uuid,target_id uuid,target_type text);
CREATE TABLE public.feed_posts(id uuid PRIMARY KEY,author_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,status text,post_kind text,shared_post_id uuid,video_url text,expires_at timestamptz,community_visible boolean);
CREATE TABLE public.feed_post_comments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),post_id uuid NOT NULL REFERENCES public.feed_posts(id) ON DELETE CASCADE,author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,parent_id uuid,body text CHECK(char_length(body) BETWEEN 1 AND 1000),created_at timestamptz DEFAULT now(),UNIQUE(id,post_id),FOREIGN KEY(parent_id,post_id) REFERENCES public.feed_post_comments(id,post_id) ON DELETE SET NULL(parent_id));
CREATE TABLE public.feed_post_checks(id uuid PRIMARY KEY,post_id uuid REFERENCES public.feed_posts(id) ON DELETE CASCADE,user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(post_id,user_id));
ALTER TABLE public.notifications ALTER COLUMN created_at SET DEFAULT now();
ALTER TABLE public.notifications ADD FOREIGN KEY(user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT SELECT,INSERT,DELETE ON public.feed_post_checks TO authenticated;
ALTER TABLE public.feed_post_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY signed_check ON public.feed_post_checks FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
ALTER TABLE public.feed_post_comments ENABLE ROW LEVEL SECURITY;
GRANT SELECT,DELETE ON public.feed_post_comments TO authenticated;
GRANT SELECT,INSERT ON public.feed_post_comments TO service_role;
CREATE POLICY comment_read ON public.feed_post_comments FOR SELECT TO authenticated USING(true);
CREATE POLICY comment_delete ON public.feed_post_comments FOR DELETE TO authenticated USING(author_id=auth.uid());
INSERT INTO public.membership_authorizations SELECT id,'pro','active','active',NULL FROM public.profiles;
INSERT INTO public.user_preferences SELECT id,true FROM public.profiles ON CONFLICT (user_id) DO UPDATE SET notifications_enabled=true;
INSERT INTO public.feed_posts VALUES(public.fixture_id(50),public.fixture_id(2),'approved','discussion',NULL,NULL,NULL,true);
INSERT INTO public.feed_post_comments(id,post_id,author_id,body) VALUES(public.fixture_id(51),public.fixture_id(50),public.fixture_id(3),'synthetic parent');
INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body) VALUES(public.fixture_id(90),public.fixture_id(2),'team',public.fixture_id(99),'review','preserve','synthetic legacy');
CREATE FUNCTION public.fixture_principal(n int) RETURNS void LANGUAGE plpgsql AS $f$
BEGIN
 PERFORM set_config('app.test.uid',public.fixture_id(n)::text,true);
 PERFORM set_config('app.fixture.jwt',jsonb_build_object('role','authenticated','session_id',public.fixture_id(100+n),'aal','aal1','is_anonymous',false)::text,true);
END $f$;
`;
const bridgeSetup=String.raw`
ALTER TABLE hoopcheck_deletion_private.frozen_accounts ADD COLUMN request_id uuid;
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE hoopcheck_deletion_private.worker_state(request_id uuid PRIMARY KEY,policy_version text,fence uuid,next_step integer);
CREATE TABLE hoopcheck_deletion_private.private_rows_approvals(request_id uuid,policy_version text,owner_rows_cleared boolean,dependency_review_cleared boolean,apple_receipt_retention_cleared boolean,legal_hold_cleared boolean);
CREATE TABLE hoopcheck_deletion_private.worker_receipts(request_id uuid,step_number int,receipt text);
CREATE TABLE hoopcheck_deletion_private.private_rows_receipts(request_id uuid,policy_version text);
CREATE SCHEMA hoopcheck_apple_private;
CREATE TABLE hoopcheck_apple_private.authorization_vault(owner_id uuid);
CREATE FUNCTION public.assert_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql STABLE AS $fixture_worker$
 SELECT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id WHERE w.request_id=p_request AND r.user_id=p_owner AND w.fence=p_fence)
$fixture_worker$;
`;
function reviewedBridge(){
 const sql=read("../notification_activity_retention_review_only.sql");
 const pairs=[
 ["hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid)","02f235f4ed732a718aa04e328bd79a83"],
 ["hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean)","4997f6f30d83a9471ab9b931dfadb4c8"],
 ["hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)","61b4b208c031433e936df39b131c3ab8"],
 ["hoopcheck_export_private.work_one()","253468c3fe889dc23b06f3e03936e3c6"],
 ["hoopcheck_export_private.work_one_comment_v9()","8bdec4de45461dfae6fcab5ec6f3455a"]];
 assert.ok(!sql.includes("$bridge_fixture$"));
 let expr="$bridge_fixture$"+unwrap(sql)+"$bridge_fixture$";
 for(const [reg,digest] of pairs){
  assert.equal(sql.split(digest).length,2);
  expr="replace("+expr+",'"+digest+"',(select md5(prosrc) from pg_proc where oid='"+reg+"'::regprocedure))";
 }
 return "SELECT "+expr+"\n\\gexec\n";
}
const pushSetup=[
 unwrap(read("../../migrations/20261222110300_private_chat_push_foundation.sql")),
 unwrap(read("../../migrations/20261222110400_private_chat_push_expo_receipts.sql")),
 "CREATE TABLE hoopcheck_push_private.group_config(singleton boolean PRIMARY KEY,enabled boolean); INSERT INTO hoopcheck_push_private.group_config VALUES(true,false);",
 read("./fixtures/private_chat_push_installed_20261226.fixture.sql"),
 "CREATE TRIGGER queue_private_group_os_push AFTER INSERT ON public.notifications FOR EACH ROW WHEN (((new.target_type = 'private_group_event'::text) AND (new.notification_type = 'private_group_message'::text))) EXECUTE FUNCTION hoopcheck_push_private.queue_group_notice();"
].join("\n");
const cases=String.raw`
-- Each new gate may be enabled only inside this disposable rolled-back fixture.
UPDATE hoopcheck_push_private.config SET enabled=true;
UPDATE hoop_dm_private.notice_config SET enabled=true;
UPDATE hoopcheck_push_private.dm2_config SET enabled=true;
UPDATE hoopfeed_check_alert_private.config SET enabled=true;
UPDATE hoopfeed_text_receipt_private.policy SET enabled=true;
UPDATE hoopfeed_comment_alert_private.config SET comment_enabled=true,reply_enabled=true;
INSERT INTO hoopcheck_push_private.preferences VALUES(public.fixture_id(2),true);
INSERT INTO hoopcheck_push_private.devices(id,owner_id,session_id,installation_id,platform,token,revision)
VALUES(public.fixture_id(202),public.fixture_id(2),public.fixture_id(102),public.fixture_id(302),'ios','ExpoPushToken[synthetic_recipient_123456789]',public.fixture_id(402));
SELECT public.fixture_principal(2);
SET LOCAL ROLE authenticated;
SELECT public.fixture_assert(public.hoopfeed_check_alert_consent(true),'Check consent');
SELECT public.fixture_assert(public.hoopfeed_comment_alert_consent('comment',true),'comment consent');
RESET ROLE;
SELECT public.fixture_principal(3);
SET LOCAL ROLE authenticated;
SELECT public.fixture_assert(public.hoopfeed_comment_alert_consent('reply',true),'reply consent');
RESET ROLE;
SELECT public.fixture_principal(1);
INSERT INTO hoop_dm_private.messages(id,conversation_id,sender_id,body,created_at) VALUES(public.fixture_id(60),public.fixture_id(4),public.fixture_id(1),'synthetic DM',now());
SET CONSTRAINTS ALL IMMEDIATE;
SET CONSTRAINTS ALL DEFERRED;
SELECT public.fixture_assert((SELECT count(*)=1 AND bool_and(device_id=public.fixture_id(202)) FROM hoopcheck_push_private.deliveries WHERE notice_id=public.fixture_id(60)),'composed DM2 queue recipient');
SET LOCAL ROLE authenticated;
INSERT INTO public.feed_post_checks(id,post_id,user_id) VALUES(public.fixture_id(61),public.fixture_id(50),public.fixture_id(1));
SET CONSTRAINTS ALL IMMEDIATE;
SET CONSTRAINTS ALL DEFERRED;
RESET ROLE;
SELECT public.fixture_assert((SELECT count(*)=1 AND bool_and(user_id=public.fixture_id(2)) FROM public.notifications WHERE notification_type='feed_post_check'),'composed Check notice');
`;
function commentCase(kind,parent,recipient) {
 const text="synthetic composed "+kind;
 return [
 "SELECT public.fixture_principal(1); SET LOCAL ROLE authenticated;",
 "SELECT public.hoopfeed_begin_text_comment_moderation(public.fixture_id(50),"+parent+",'"+sha(text)+"') AS claim \\gset",
 "RESET ROLE;",
 "SELECT set_config('app.test.uid','',true),set_config('app.fixture.jwt','{\"role\":\"service_role\"}',true); SET LOCAL ROLE service_role;",
 "SELECT public.fixture_assert(public.hoopfeed_record_text_comment_clean(:'claim'::uuid,public.fixture_id(1),'"+sha(text)+"','"+sha("provider:"+text)+"'),'signed receipt'); RESET ROLE;",
 "SELECT public.fixture_principal(1); SET LOCAL ROLE authenticated;",
 "SELECT public.fixture_assert((public.hoopfeed_publish_text_comment_receipt(:'claim'::uuid,'"+text+"')->>'id') IS NOT NULL,'published "+kind+"');",
 "SET CONSTRAINTS ALL IMMEDIATE; SET CONSTRAINTS ALL DEFERRED; RESET ROLE;",
 "SELECT public.fixture_assert((SELECT count(*)=1 AND bool_and(user_id=public.fixture_id("+recipient+")) FROM public.notifications WHERE notification_type='feed_post_"+kind+"'),'composed "+kind+" exact recipient');"
 ].join("\n");
}
const finalCases=String.raw`
-- Reject cross-target kinds even though both kinds are in the final allowlist.
DO $bad_pair$ DECLARE got text; BEGIN
 BEGIN
  INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body) VALUES(public.fixture_id(91),public.fixture_id(2),'team',public.fixture_id(99),'dm2_message','New HoopChat message','Open HoopChat to view your activity.');
  RAISE EXCEPTION 'invalid DM pair admitted';
 EXCEPTION WHEN check_violation THEN GET STACKED DIAGNOSTICS got=CONSTRAINT_NAME;
  IF got <> 'hoop_dm_notice_pair' THEN RAISE; END IF;
 END;
 BEGIN
  INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body) VALUES(public.fixture_id(92),public.fixture_id(2),'team',public.fixture_id(99),'feed_post_reply','New HoopFeed reply','Open HoopFeed to view your activity.');
  RAISE EXCEPTION 'invalid Feed pair admitted';
 EXCEPTION WHEN check_violation THEN GET STACKED DIAGNOSTICS got=CONSTRAINT_NAME;
  IF got <> 'hoopfeed_check_alert_pair' THEN RAISE; END IF;
 END;
END $bad_pair$;
SELECT public.fixture_assert((SELECT count(*)=1 FROM public.notifications WHERE id=public.fixture_id(90)),'legacy notice preserved');
SELECT public.fixture_assert((SELECT NOT enabled FROM hoopcheck_push_private.group_config WHERE singleton),'group push remains held');
SELECT 'PASS composed notification launch: DM2, Check, comment, reply, legacy, exact pairing and group hold';
`;
const bridgeCases=String.raw`
-- Notification-specific D5/V9 bridge runs privately after exact owner,
-- step/fence, freeze, Apple and legal-hold prerequisites. This fixture
-- explicitly creates only synthetic operator approvals, never real ones.
SELECT public.fixture_assert((SELECT count(*)=2 FROM hoopcheck_export_private.notification_activity_owned(public.fixture_id(2)) WHERE section='notification_activity_consent'),'owner consent projection');
SELECT public.fixture_assert((SELECT count(*)=2 FROM hoopcheck_export_private.notification_activity_owned(public.fixture_id(1)) WHERE section='comment_moderation_receipt_status'),'own receipt status projection');
SELECT public.fixture_assert(NOT EXISTS(SELECT FROM hoopcheck_export_private.notification_activity_owned(public.fixture_id(1)) WHERE payload ?| ARRAY['owner_id','session_id','text_sha','provider_sha','receipt_id','comment_id','post_id','parent_id','actor_id','recipient_id']),'no exported peer/session/provider proof');
SELECT public.fixture_assert(NOT has_function_privilege('authenticated','hoopcheck_export_private.notification_activity_owned(uuid)','EXECUTE') AND NOT has_function_privilege('service_role','hoopcheck_deletion_private.retire_notification_activity(uuid,uuid,uuid,text)','EXECUTE'),'private helpers not client/service callable');
INSERT INTO public.account_deletion_requests VALUES(public.fixture_id(80),public.fixture_id(1));
INSERT INTO hoopcheck_deletion_private.worker_state VALUES(public.fixture_id(80),'synthetic-v1',public.fixture_id(81),8);
INSERT INTO hoopcheck_deletion_private.frozen_accounts(owner_id,request_id) VALUES(public.fixture_id(1),public.fixture_id(80));
INSERT INTO hoopcheck_deletion_private.private_rows_approvals VALUES(public.fixture_id(80),'synthetic-v1',true,true,true,false);
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fixture_id(80),6,'apple_revocations_verified');
SELECT set_config('app.test.uid','',true),set_config('app.fixture.jwt','{"role":"service_role"}',true);
SELECT public.fixture_assert(hoopcheck_deletion_private.retire_notification_activity(public.fixture_id(80),public.fixture_id(1),public.fixture_id(81),'synthetic-v1') IS NULL,'legal hold blocks helper');
SELECT public.fixture_assert(NOT hoopcheck_deletion_private.notification_activity_absent(public.fixture_id(1)),'blocked retirement preserves data');
UPDATE hoopcheck_deletion_private.private_rows_approvals SET legal_hold_cleared=true;
SELECT public.fixture_assert(hoopcheck_deletion_private.retire_notification_activity(public.fixture_id(80),public.fixture_id(1),public.fixture_id(82),'synthetic-v1') IS NULL,'wrong fence blocks helper');
-- Exercise the actual step-8 entrypoint, not just its helper.
INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body)
VALUES(public.fixture_id(93),public.fixture_id(1),'team',public.fixture_id(99),'review','synthetic','synthetic');
INSERT INTO public.feed_post_bookmarks VALUES(public.fixture_id(1)),(public.fixture_id(2));
CREATE FUNCTION hoopcheck_deletion_private.fixture_reject_receipt() RETURNS trigger LANGUAGE plpgsql AS $fixture_fail$
BEGIN RAISE EXCEPTION 'fixture receipt failure'; END $fixture_fail$;
CREATE TRIGGER fixture_reject_receipt BEFORE INSERT ON hoopcheck_deletion_private.private_rows_receipts
FOR EACH ROW EXECUTE FUNCTION hoopcheck_deletion_private.fixture_reject_receipt();
DO $atomicity$
BEGIN
 BEGIN
  PERFORM hoopcheck_deletion_private.restricted_rows_step(public.fixture_id(80),public.fixture_id(1),public.fixture_id(81),'synthetic-v1',false);
  RAISE EXCEPTION 'fixture expected receipt failure';
 EXCEPTION WHEN raise_exception THEN
  IF SQLERRM IS DISTINCT FROM 'fixture receipt failure' THEN RAISE; END IF;
 END;
END $atomicity$;
SELECT public.fixture_assert(NOT hoopcheck_deletion_private.notification_activity_absent(public.fixture_id(1))
 AND EXISTS(SELECT FROM public.notifications WHERE id=public.fixture_id(93))
 AND EXISTS(SELECT FROM public.feed_post_bookmarks WHERE user_id=public.fixture_id(1))
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.private_rows_receipts WHERE request_id=public.fixture_id(80))
 AND EXISTS(SELECT FROM hoopcheck_deletion_private.private_rows_approvals WHERE request_id=public.fixture_id(80)),
 'receipt failure atomically rolls back retirement and original worker changes');
DROP TRIGGER fixture_reject_receipt ON hoopcheck_deletion_private.private_rows_receipts;
DROP FUNCTION hoopcheck_deletion_private.fixture_reject_receipt();
SELECT public.fixture_assert(hoopcheck_deletion_private.restricted_rows_step(public.fixture_id(80),public.fixture_id(1),public.fixture_id(81),'synthetic-v1',false),'actual restricted rows worker');
SELECT public.fixture_assert((SELECT notification_activity_counts=
 '{"check_consent":0,"check_source":1,"comment_consent":0,"comment_source":2,"text_receipt":2,"dm2_actor_notice":1}'::jsonb
 AND notifications=1 AND saved_posts=1 AND apple_receipts=0
 FROM hoopcheck_deletion_private.private_rows_receipts WHERE request_id=public.fixture_id(80)),'exact aggregate receipt counts');
SELECT public.fixture_assert(hoopcheck_deletion_private.restricted_rows_step(public.fixture_id(80),public.fixture_id(1),public.fixture_id(81),'synthetic-v1',false),'existing receipt retry');
SELECT public.fixture_assert(EXISTS(SELECT FROM public.feed_post_bookmarks WHERE user_id=public.fixture_id(2))
 AND NOT EXISTS(SELECT FROM public.feed_post_bookmarks WHERE user_id=public.fixture_id(1)), 'legacy owner-only retirement');
UPDATE hoopcheck_deletion_private.worker_state SET next_step=10 WHERE request_id=public.fixture_id(80);
SELECT public.fixture_assert(hoopcheck_deletion_private.restricted_rows_step(public.fixture_id(80),public.fixture_id(1),public.fixture_id(81),'synthetic-v1',true),'actual step 10 restricted absence');
SELECT public.fixture_assert(NOT hoopcheck_deletion_private.verify_known_account_absence(public.fixture_id(80),public.fixture_id(1),public.fixture_id(81)),'complete step 10 fails without prior receipts/auth absence');
-- Separate already-absent synthetic subject proves the complete Step 10 body
-- reaches all absence predicates without deleting an authentication account.
INSERT INTO public.account_deletion_requests VALUES(public.fixture_id(96),public.fixture_id(95));
INSERT INTO hoopcheck_deletion_private.worker_state VALUES(public.fixture_id(96),'synthetic-v1',public.fixture_id(97),10);
INSERT INTO hoopcheck_deletion_private.frozen_accounts(owner_id,request_id) VALUES(public.fixture_id(95),public.fixture_id(96));
INSERT INTO hoopcheck_deletion_private.export_cleanup_receipts VALUES(public.fixture_id(96),'synthetic-v1');
INSERT INTO hoopcheck_deletion_private.review_retention_receipts VALUES(public.fixture_id(96),'synthetic-v1');
INSERT INTO hoopcheck_deletion_private.reel_erasure_receipts VALUES(public.fixture_id(96),'synthetic-v1');
SELECT public.fixture_assert(hoopcheck_deletion_private.verify_known_account_absence(public.fixture_id(96),public.fixture_id(95),public.fixture_id(97)),'complete step 10 verifies already-absent synthetic subject');
SELECT public.fixture_assert(hoopcheck_export_private.work_one()='disabled' AND hoopcheck_export_private.work_one_comment_v9()='disabled','exact installed export workers remain disabled');
SELECT 'PASS actual notification worker hooks: atomic receipt, retry, step 10 absence, disabled exports';
SELECT public.fixture_assert(hoopcheck_deletion_private.notification_activity_absent(public.fixture_id(1)),'new subject notification rows absent');
SELECT public.fixture_assert((SELECT count(*)=1 FROM public.notifications WHERE id=public.fixture_id(90)) AND
 (SELECT count(*)=1 FROM hoop_dm_private.messages WHERE id=public.fixture_id(60)) AND
 (SELECT count(*)=3 FROM public.feed_post_comments WHERE post_id=public.fixture_id(50)) AND
 (SELECT count(*)=2 FROM hoopcheck_export_private.notification_activity_owned(public.fixture_id(2)) WHERE section='notification_activity_consent'),'unrelated notice, original sources, other consent preserved');
SELECT 'PASS notification D5/V9 bridge: exact fenced count-only retirement and minimal owner projection';
`;
test("composed notification review is deterministic and rollback-only",()=>{
 const first=generate();assert.equal(first,generate());assert.match(first,/ROLLBACK;\s*$/);
 assert.doesNotMatch(first,/^COMMIT;$/m);
});
test("real PG17 composed notification constraints and exact synthetic producers",{
 skip:process.env.GITHUB_ACTIONS!=="true"||process.env.GITHUB_WORKFLOW!=="Private chat push offline acceptance"
},()=>{
 const baseline=["BEGIN;",read("./fixtures/dm2_os_push_setup.fixture.sql"),feedSetup,bridgeSetup,
 read("./hoopfeed_text_receipt_fixture_helpers.sql"),
 "REVOKE ALL ON FUNCTION private.hoopfeed_can_read_author(uuid),private.hoopfeed_can_read_post_author(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role; GRANT EXECUTE ON FUNCTION private.hoopfeed_can_read_author(uuid),private.hoopfeed_can_read_post_author(uuid,boolean) TO authenticated;",
 "CREATE TRIGGER hoopfeed_comment_parent_guard BEFORE INSERT OR UPDATE OF parent_id,post_id ON public.feed_post_comments FOR EACH ROW EXECUTE FUNCTION public.hoopfeed_validate_comment_parent();",
 pushSetup].join("\n");
 const sql=[baseline,reviewedInFixture(generate()),reviewedBridge(),read("./fixtures/notification_worker_hooks_baseline.fixture.sql"),
 unwrap(read("../notification_activity_worker_hooks_review_only.sql")),cases,commentCase("comment","NULL",2),
 commentCase("reply","public.fixture_id(51)",3),finalCases,bridgeCases,"ROLLBACK;",
 "SELECT CASE WHEN to_regnamespace('hoopfeed_comment_alert_private') IS NULL AND to_regnamespace('hoop_dm_private') IS NULL THEN 'PASS rollback absence' ELSE 'FAIL rollback absence' END;"].join("\n");
 const r=spawnSync("psql",["-X","-h","127.0.0.1","-U","postgres","-d","fixture","-v","ON_ERROR_STOP=1","-A","-t","-q"],{
 input:sql,encoding:"utf8",timeout:60000,env:{PATH:process.env.PATH,PGPASSWORD:"fixture"}
 });
 assert.equal(r.status,0,r.stderr||String(r.error));
 assert.match(r.stdout,/PASS composed notification launch: DM2, Check, comment, reply, legacy, exact pairing and group hold/);
 assert.match(r.stdout,/PASS notification D5\/V9 bridge: exact fenced count-only retirement and minimal owner projection/);
 assert.match(r.stdout,/PASS actual notification worker hooks: atomic receipt, retry, step 10 absence, disabled exports/);
 assert.match(r.stdout,/PASS rollback absence/);
});
