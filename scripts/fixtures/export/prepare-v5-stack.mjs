// Render a bounded synthetic projection packet, not a clone of a managed DB.
// No net, psql, credentials or roles/users DDL. Auth and Storage stay real.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {join} from "node:path";
const [repo,owner,outsider]=process.argv.slice(2);
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
assert.ok(repo?.startsWith("/")&&uuid.test(owner??"")&&uuid.test(outsider??"")&&owner!==outsider);
const sql=path=>readFile(join(repo,"supabase",path),"utf8");
const cut=(s,a,b)=>{const x=s.indexOf(a),y=s.indexOf(b,x+1);assert.ok(x>=0&&y>x);return s.slice(x,y);};
const tests=n=>sql("tests/account_export_"+n+"_isolated.sql");
const candidate=n=>sql("candidates/"+n+"_review_only.sql");
const fixture=[
 "fulfillment","attendance_v2","group_chat_v3","chat_attachments_v4","comment_checks_v5"
];
const a=await Promise.all(fixture.map(tests));
const freeze=await sql("candidates/appstore_deletion_account_freeze.sql");
const mfa=await sql("migrations/20261118162456_opted_in_mfa_enforcement.sql");
const declarations=cut(a[0],"CREATE TABLE public.profiles","INSERT INTO auth.users");
assert.ok(!/\b(?:auth|storage)\./.test(declarations)&&!/^\\/m.test(declarations));
const v2=cut(a[1],"CREATE SCHEMA hoopcheck_arena_personal","INSERT INTO hoopcheck_arena_personal.entries");
const v3=cut(a[2],"ALTER TABLE public.profiles","\\ir ../candidates/hoopchat_private_groups_review_only.sql");
const v4=cut(a[3],"ALTER TABLE public.player_contact_messages","UPDATE public.player_contact_messages");
const v5=cut(a[4],"CREATE SCHEMA hoopcheck_comment_checks_private","UPDATE hoopcheck_export_private.policy")
 .replaceAll("11111111-1111-4111-8111-111111111111",owner)
 .replaceAll("22222222-2222-4222-8222-222222222222",outsider);
const authHelpers=cut(freeze,"CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.caller_not_frozen()","-- Existing policies remain unchanged.")
 +cut(mfa,"CREATE OR REPLACE FUNCTION hoopcheck_security.mfa_satisfied()","-- Restrictive policies AND");
const header=`
DO $fixture$ BEGIN
 IF current_database()<>'postgres' OR current_user<>'postgres'
 OR current_setting('hoopcheck.v5_local_fixture',true) IS DISTINCT FROM 'only_synthetic_loopback'
 OR to_regclass('public.profiles') IS NOT NULL
 OR EXISTS(SELECT FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public' AND c.relkind IN ('r','p'))
 OR to_regnamespace('hoopcheck_export_private') IS NOT NULL
 OR (SELECT count(*) FROM auth.users)<>2
 OR (SELECT count(*) FROM auth.users WHERE id IN ('${owner}','${outsider}') AND email_confirmed_at IS NOT NULL)<>2
 THEN RAISE EXCEPTION 'Exact fresh local V5 fixture required'; END IF;
END $fixture$;
`;
const fixturePrivacy=`
-- Synthetic projection tables never have REST data grants. Only reviewed RPCs.
DO $fixture$ DECLARE r record; BEGIN
 FOR r IN SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
 WHERE n.nspname='public' AND c.relkind='r'
 LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',r.relname);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated,service_role',r.relname);
 END LOOP;
END $fixture$;
`;
const seed=`
INSERT INTO public.profiles(id,display_name,moderation_status) VALUES
 ('${owner}','V5-SYNTHETIC-OWNER','normal'),('${outsider}','V5-SYNTHETIC-OUTSIDER','normal');
INSERT INTO public.player_contact_messages(id,sender_id,body)
 SELECT gen_random_uuid(),'${owner}','fixture-owner-'||g FROM generate_series(1,60) g;
INSERT INTO public.player_contact_messages(id,sender_id,body) VALUES
 (gen_random_uuid(),'${outsider}','DO_NOT_INCLUDE_FOREIGN_FIXTURE');
`;
const authReady=`
DO $fixture$ BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid='public.confirm_active_account_session()'::regprocedure)<>'1e4288ad9b9d70031d5496f6c2e999b9'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid='hoopcheck_security.mfa_satisfied()'::regprocedure)<>'a33b1ec1ad58e5d6539e8ba490b1392e'
 THEN RAISE EXCEPTION 'Auth helper fingerprint mismatch'; END IF;
END $fixture$;
`;
const held=stage=>`
DO $fixture$ BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs)
 OR EXISTS(SELECT FROM hoopcheck_export_private.events)
 OR EXISTS(SELECT FROM hoopcheck_export_private.records)
 THEN RAISE EXCEPTION 'Export ${stage} departed from empty held baseline'; END IF;
END $fixture$;
`;
const chain=await Promise.all(fixture.map(x=>candidate("account_export_"+x)));
const group=await candidate("hoopchat_private_groups");
const output=[
 "SET hoopcheck.v5_local_fixture='only_synthetic_loopback';",header,
 declarations,seed,v2,"CREATE SCHEMA hoopcheck_security;",authHelpers,authReady,chain[0],held("V1"),
 chain[1],held("V2"),v3,group,chain[2],held("V3"),v4,chain[3],held("V4"),
 v5,chain[4],held("V5"),fixturePrivacy,
 `CREATE POLICY v5_fixture_signed_owner_insert ON storage.objects FOR INSERT TO authenticated
   WITH CHECK(bucket_id='v5-private-fixture' AND (storage.foldername(name))[1]=auth.uid()::text
     AND public.confirm_active_account_session());
 CREATE POLICY v5_fixture_signed_owner_select ON storage.objects FOR SELECT TO authenticated
   USING(bucket_id='v5-private-fixture' AND (storage.foldername(name))[1]=auth.uid()::text
     AND public.confirm_active_account_session());`,
 "NOTIFY pgrst, 'reload schema';"
].join("\n");
assert.ok(output.length<130000);process.stdout.write(output);
