// Disposable fixture; DM_PGLITE may point to a locally installed package entry. No live endpoints.
const {PGlite}=await import(process.env.DM_PGLITE||"@electric-sql/pglite");
import assert from "node:assert/strict";import fs from "node:fs";
const db=new PGlite(),uid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),a=uid(1),b=uid(2),x=uid(3),c=uid(4),p=uid(5);
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA auth; CREATE SCHEMA hoop_dm_private; CREATE SCHEMA hoopcheck_security;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.test.uid',true),'')::uuid $$;
GRANT USAGE ON SCHEMA auth TO authenticated; GRANT EXECUTE ON FUNCTION auth.uid() TO authenticated;
CREATE TABLE public.test_accounts(id uuid primary key, good boolean, session_ok boolean, mfa_ok boolean);
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT coalesce((SELECT session_ok FROM public.test_accounts WHERE id=auth.uid()),false) $$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT coalesce((SELECT mfa_ok FROM public.test_accounts WHERE id=auth.uid()),false) $$;
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
CREATE TABLE public.user_preferences(user_id uuid primary key,notifications_enabled boolean);
CREATE TABLE hoop_dm_private.config(singleton boolean primary key,enabled boolean,requests_enabled boolean);
INSERT INTO hoop_dm_private.config VALUES(true,true,true);
CREATE TABLE hoop_dm_private.conversations(id uuid PRIMARY KEY,participant_a_id uuid,participant_b_id uuid,started_by uuid,status text);
CREATE TABLE hoop_dm_private.messages(id uuid PRIMARY KEY,conversation_id uuid,sender_id uuid,body text,created_at timestamptz default now());
CREATE TABLE hoop_dm_private.participant_state(conversation_id uuid,member_id uuid,muted boolean,archived boolean,hidden_at timestamptz,declined_at timestamptz);
CREATE TABLE hoop_dm_private.message_hidden(message_id uuid,member_id uuid);
CREATE FUNCTION hoop_dm_private.actor() RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT auth.uid() $$;
CREATE FUNCTION hoop_dm_private.member_ok(p_id uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT coalesce((SELECT good FROM public.test_accounts WHERE id=p_id),false) $$;
CREATE FUNCTION hoop_dm_private.blocked(a uuid,b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT FROM public.user_blocks WHERE (blocker_id=a AND blocked_id=b) OR (blocker_id=b AND blocked_id=a)) $$;
CREATE FUNCTION hoop_dm_private.peer(p_conversation uuid,a uuid,allow_blocked boolean) RETURNS uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT CASE WHEN c.participant_a_id=a THEN c.participant_b_id ELSE c.participant_a_id END FROM hoop_dm_private.conversations c WHERE c.id=p_conversation $$;
CREATE TABLE public.notifications(id uuid PRIMARY KEY,user_id uuid,target_type text,target_id uuid,notification_type text,title text,body text,read_at timestamptz,created_at timestamptz,
CONSTRAINT notifications_notification_type_check CHECK (((notification_type = ANY (ARRAY['review'::text, 'rating'::text, 'update'::text, 'game_reminder'::text, 'group_request'::text, 'group_approved'::text, 'group_report'::text])) OR (notification_type = 'chat_message'::text) OR (notification_type = 'trust_score'::text) OR (notification_type = ANY (ARRAY['group_invitation'::text, 'group_channel_message'::text])) OR (notification_type = 'private_group_message'::text) OR (notification_type = 'new_follower'::text))),
CONSTRAINT notifications_target_type_check CHECK (((target_type = ANY (ARRAY['team'::text, 'coach'::text, 'league'::text, 'game'::text])) OR (target_type = 'conversation'::text) OR (target_type = ANY (ARRAY['group_invite'::text, 'group_discussion'::text])) OR (target_type = 'private_group_event'::text) OR (target_type = 'follow_event'::text))),
CONSTRAINT hoopchat_notification_pair_check CHECK ((target_type='conversation')=(notification_type='chat_message')));
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
GRANT SELECT,UPDATE ON public.notifications TO authenticated;
CREATE POLICY own_notice ON public.notifications FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
INSERT INTO public.test_accounts VALUES('${a}',true,true,true),('${b}',true,true,true),('${x}',true,true,true);
INSERT INTO hoop_dm_private.conversations VALUES('${c}','${a}','${b}','${a}','accepted'),('${p}','${a}','${b}','${a}','pending');
`);
let sql=fs.readFileSync(new URL('../dm2_in_app_notice_dark_review_only.sql',import.meta.url),'utf8');
// Exact catalog guard is tested against synthetic fixture helpers; only fixture digest substitution.
for(const [reg,old] of [['hoop_dm_private.actor()','87f93b2213e75504f5ddbe3924f56586'],['hoop_dm_private.member_ok(uuid)','ee511a0b29c4a1f678aa56677bff4b78'],['hoop_dm_private.blocked(uuid,uuid)','2050d01d2cabebef904e0aa850b5c2dd'],['hoop_dm_private.peer(uuid,uuid,boolean)','5687b78b297d93f10196c25e33db36c5']]){
 const r=await db.query("select md5(prosrc) as digest from pg_proc where oid=$1::regprocedure",[reg]);sql=sql.replace(old,r.rows[0].digest);
}
await db.exec(sql.replace(/ROLLBACK;\n$/,'COMMIT;\n'));
// Add exact-shape local FK + reviewed-scope mock contracts. The production
// digests were independently read-only verified; substitute fixture stubs only.
await db.exec(`
CREATE TABLE public.profiles(id uuid PRIMARY KEY);
INSERT INTO public.profiles VALUES('${a}'),('${b}'),('${x}');
ALTER TABLE hoop_dm_private.conversations ADD CONSTRAINT conversations_participant_a_id_fkey FOREIGN KEY(participant_a_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.conversations ADD CONSTRAINT conversations_participant_b_id_fkey FOREIGN KEY(participant_b_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.conversations ADD CONSTRAINT conversations_started_by_fkey FOREIGN KEY(started_by) REFERENCES public.profiles(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.messages ADD CONSTRAINT messages_conversation_id_fkey FOREIGN KEY(conversation_id) REFERENCES hoop_dm_private.conversations(id) ON DELETE CASCADE;
ALTER TABLE hoop_dm_private.messages ADD CONSTRAINT messages_sender_id_fkey FOREIGN KEY(sender_id) REFERENCES public.profiles(id) ON DELETE CASCADE;
CREATE SCHEMA hoopcheck_deletion_private; CREATE SCHEMA hoopcheck_export_private;
CREATE FUNCTION hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT true $$;
CREATE FUNCTION hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT true $$;
CREATE FUNCTION hoopcheck_export_private.work_one() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT true $$;
CREATE FUNCTION hoopcheck_export_private.work_one_comment_v9() RETURNS boolean LANGUAGE sql SECURITY DEFINER AS $$ SELECT true $$;
CREATE FUNCTION hoop_dm_private.prepare_reviewed_erasure(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean) TO service_role;
REVOKE ALL ON FUNCTION hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid) TO service_role;
REVOKE ALL ON FUNCTION hoopcheck_export_private.work_one() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_export_private.work_one() TO service_role;
REVOKE ALL ON FUNCTION hoopcheck_export_private.work_one_comment_v9() FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION hoop_dm_private.prepare_reviewed_erasure(uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoop_dm_private.erasure_messages(id uuid PRIMARY KEY,owner_id uuid,body text);
`);
let retirement=fs.readFileSync(new URL('../dm2_notice_source_retirement_review_only.sql',import.meta.url),'utf8');
for(const [reg,old] of [
['hoopcheck_deletion_private.restricted_rows_absent(uuid,uuid)','02f235f4ed732a718aa04e328bd79a83'],
['hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean)','4997f6f30d83a9471ab9b931dfadb4c8'],
['hoopcheck_deletion_private.verify_known_account_absence(uuid,uuid,uuid)','61b4b208c031433e936df39b131c3ab8'],
['hoopcheck_export_private.work_one()','253468c3fe889dc23b06f3e03936e3c6'],
['hoopcheck_export_private.work_one_comment_v9()','8bdec4de45461dfae6fcab5ec6f3455a'],
['hoop_dm_private.prepare_reviewed_erasure(uuid)','22213846e9eec9c1f50b17601ef54d83']]){
 const q=await db.query("select md5(prosrc) as digest from pg_proc where oid=$1::regprocedure",[reg]);retirement=retirement.replace(old,q.rows[0].digest);
}
// A changed private-table grant leaves ordinary roles able to trigger privileged
// source-notice removal. A matching function body cannot bless an ACL or
// SECURITY DEFINER change either. Reject each drift before installing triggers.
await db.exec("GRANT DELETE ON hoop_dm_private.messages TO authenticated");
await assert.rejects(db.exec(retirement),/DM2 notice retirement ACL parity requires review/);
await db.exec("ROLLBACK; REVOKE DELETE ON hoop_dm_private.messages FROM authenticated");
await db.exec("GRANT EXECUTE ON FUNCTION hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean) TO authenticated");
await assert.rejects(db.exec(retirement),/DM2 notice retirement ACL parity requires review/);
await db.exec("ROLLBACK; REVOKE EXECUTE ON FUNCTION hoopcheck_deletion_private.restricted_rows_step(uuid,uuid,uuid,text,boolean) FROM authenticated");
await db.exec("ALTER FUNCTION hoopcheck_export_private.work_one_comment_v9() SECURITY INVOKER");
await assert.rejects(db.exec(retirement),/DM2 notice retirement ACL parity requires review/);
await db.exec("ROLLBACK; ALTER FUNCTION hoopcheck_export_private.work_one_comment_v9() SECURITY DEFINER");
console.log("PASS retirement preflight rejects source DELETE, helper EXECUTE and helper definer drift");
await db.exec(retirement.replace(/ROLLBACK;\n$/,'COMMIT;\n'));

async function impersonate(id){await db.exec("RESET ROLE; SELECT set_config('app.test.uid','"+id+"',false);");}
async function insert(n,thread=c,sender=a,body="hi"){await impersonate(sender);await db.query("INSERT INTO hoop_dm_private.messages(id,conversation_id,sender_id,body) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING",[uid(n),thread,sender,body]);}
async function counts(){return (await db.query("select count(*)::int n from public.notifications")).rows[0].n;}
async function visible(id){await impersonate(id);await db.exec("SET ROLE authenticated");const r=await db.query("select id,notification_type,title,body,target_id from public.notifications order by id");await db.exec("RESET ROLE");return r.rows;}
await insert(10);assert.equal(await counts(),0);
await db.exec("UPDATE hoop_dm_private.notice_config SET enabled=true");
await insert(11);assert.equal(await counts(),1);await insert(11);assert.equal(await counts(),1);
let rows=await visible(b);assert.equal(rows.length,1);assert.equal(rows[0].notification_type,"dm2_message");assert.equal(rows[0].target_id,c);assert.equal(rows[0].body,"Open HoopChat to view your activity.");
assert.equal((await visible(a)).length,0);assert.equal((await visible(x)).length,0);
await insert(12,p);assert.equal(await counts(),2);rows=await visible(b);assert.equal(rows[1].notification_type,"dm2_request");
await insert(13,p,b);assert.equal(await counts(),2);
await insert(14,c,a,"");assert.equal(await counts(),2);
await db.exec("INSERT INTO hoop_dm_private.participant_state VALUES('"+c+"','"+b+"',true,false,null,null)");
await insert(15);assert.equal(await counts(),2);assert.equal((await visible(b)).length,1);
await db.exec("UPDATE hoop_dm_private.participant_state SET muted=false,archived=true");
await insert(16);assert.equal(await counts(),2);assert.equal((await visible(b)).length,1);
await db.exec("UPDATE hoop_dm_private.participant_state SET archived=false,hidden_at=now()");
await insert(17);assert.equal(await counts(),2);
await db.exec("UPDATE hoop_dm_private.participant_state SET hidden_at=null,declined_at=now()");
await insert(18);assert.equal(await counts(),2);
await db.exec("DELETE FROM hoop_dm_private.participant_state; INSERT INTO public.user_blocks VALUES('"+b+"','"+a+"')");
await insert(19);assert.equal(await counts(),2);assert.equal((await visible(b)).length,0);
await db.exec("DELETE FROM public.user_blocks; UPDATE public.test_accounts SET good=false WHERE id='"+b+"'");
await insert(20);assert.equal(await counts(),2);assert.equal((await visible(b)).length,0);
await db.exec("UPDATE public.test_accounts SET good=true,session_ok=false WHERE id='"+b+"'");
assert.equal((await visible(b)).length,0);
await db.exec("UPDATE public.test_accounts SET session_ok=true,mfa_ok=false WHERE id='"+b+"'");
assert.equal((await visible(b)).length,0);
await db.exec("UPDATE public.test_accounts SET mfa_ok=true WHERE id='"+b+"'; INSERT INTO public.user_preferences VALUES('"+b+"',false)");
await insert(21);assert.equal(await counts(),2);assert.equal((await visible(b)).length,0);
await db.exec("DELETE FROM public.user_preferences; INSERT INTO hoop_dm_private.message_hidden VALUES('"+uid(11)+"','"+b+"')");
assert.equal((await visible(b)).length,1);assert.equal((await visible(b))[0].notification_type,"dm2_request");
await db.exec("UPDATE hoop_dm_private.conversations SET status='accepted' WHERE id='"+p+"'");
assert.equal((await visible(b)).length,0);
await insert(22,p);assert.equal(await counts(),3);
await impersonate(b);await db.exec("SET ROLE authenticated");await assert.rejects(db.query("UPDATE public.notifications SET title='leak' WHERE id=$1",[uid(22)]));await db.query("UPDATE public.notifications SET read_at=now() WHERE id=$1",[uid(22)]);await db.exec("RESET ROLE");
console.log("PASS dark default, accepted text/request exact generic recipient, duplicate/replay, self/foreign deny, recipient mute/archive/hidden/declined, bilateral block/freeze, session/MFA, master opt-out, hidden source, pending resolution, immutable read marker only");

// Source lifecycle only; no full D5 acceptance repeated.
const other=uid(40);await db.exec("INSERT INTO hoop_dm_private.conversations VALUES('"+other+"','"+x+"','"+b+"','"+x+"','accepted')");
await insert(30,other,x,"unrelated conversation");
await insert(31,c,b,"survivor's own message");
await db.exec("INSERT INTO hoop_dm_private.erasure_messages SELECT id,sender_id,body FROM hoop_dm_private.messages WHERE id='"+uid(31)+"'");
await db.exec("INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body,created_at) VALUES('"+uid(99)+"','"+b+"','team','"+c+"','update','Unrelated alert','Unrelated',now())");
let exact=await db.query("SELECT count(*)::int n FROM public.notifications WHERE target_type='dm2_conversation' AND target_id=$1",[c]);assert.equal(exact.rows[0].n,2);
// Owner's signed role cannot invoke private disposal or directly delete peer source.
await impersonate(b);await db.exec("SET ROLE authenticated");
await assert.rejects(db.query("select hoop_dm_private.retire_dm2_source_notice($1,$2,$3)",[uid(31),c,a]),{code:"42501"});
await assert.rejects(db.query("DELETE FROM hoop_dm_private.messages WHERE id=$1",[uid(30)]),{code:"42501"});
await db.exec("RESET ROLE");
// FK cascade from original sender identity must retire just notices derived from those
// conversations, not unrelated notifications or survivor's own separately retained text.
await db.query("DELETE FROM public.profiles WHERE id=$1",[a]);
assert.equal((await db.query("SELECT count(*)::int n FROM public.notifications WHERE target_type='dm2_conversation' AND target_id IN ($1,$2)",[c,p])).rows[0].n,0);
assert.equal((await db.query("SELECT count(*)::int n FROM public.notifications WHERE id IN ($1,$2)",[uid(30),uid(99)])).rows[0].n,2);
assert.equal((await db.query("SELECT body FROM hoop_dm_private.erasure_messages WHERE id=$1",[uid(31)])).rows[0].body,"survivor's own message");
assert.equal((await db.query("SELECT body FROM hoop_dm_private.messages WHERE id=$1",[uid(30)])).rows[0].body,"unrelated conversation");
// Corrupt exact-source recipient fixture must fail closed, not delete an unrelated row.
await db.query("INSERT INTO public.notifications(id,user_id,target_type,target_id,notification_type,title,body,created_at) VALUES($1,$2,'dm2_conversation',$3,'dm2_message','New HoopChat message','Open HoopChat to view your activity.',now())",[uid(32),x,other]);
await insert(32,other,x,"corrupt fixture");
await assert.rejects(db.query("DELETE FROM hoop_dm_private.messages WHERE id=$1",[uid(32)]),{code:"55000"});
assert.equal((await db.query("SELECT count(*)::int n FROM hoop_dm_private.messages WHERE id=$1",[uid(32)])).rows[0].n,1);
assert.equal((await db.query("SELECT user_id FROM public.notifications WHERE id=$1",[uid(32)])).rows[0].user_id,x);
await db.query("DELETE FROM public.notifications WHERE id=$1",[uid(32)]); // disposable corruption cleanup only
await db.query("DELETE FROM hoop_dm_private.messages WHERE id=$1",[uid(32)]);
// Exact existing V5/V9 projection includes recipient-owned metadata only, no
// target_id, peer identity or message/body. Existing recipient row deletion remains in scope.
const projection=await db.query("SELECT to_jsonb(r) payload FROM (SELECT id,target_type,notification_type,read_at,created_at FROM public.notifications WHERE user_id=$1) r ORDER BY r.id",[b]);
assert.equal(projection.rows.length,2);
assert.deepEqual(Object.keys(projection.rows[0].payload).sort(),["created_at","id","notification_type","read_at","target_type"]);
assert.equal((await db.query("SELECT count(*)::int n FROM public.notifications WHERE id=$1 AND user_id=$2",[uid(30),b])).rows[0].n,1);
console.log("PASS source/account retirement, exact type/recipient scope, wrong recipient failure/no false completion, no non-owner deletion, unrelated alerts and retained survivor history, owner-only export metadata projection");

await db.close();