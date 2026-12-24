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
// Exact send ordering regression: the real signed starter RPC inserts first,
// then clears a prior decline in the *same* transaction. The notice should
// observe the final state, while an unchanged decline or a rollback stays dark.
await db.exec("UPDATE hoop_dm_private.conversations SET status='pending' WHERE id='"+p+"'; INSERT INTO hoop_dm_private.participant_state VALUES('"+p+"','"+b+"',false,false,null,now())");
const preRepend=await counts();
await impersonate(a);
await db.exec("BEGIN");
await db.query("INSERT INTO hoop_dm_private.messages(id,conversation_id,sender_id,body) VALUES($1,$2,$3,$4)",[uid(23),p,a,"Fresh request"]);
assert.equal(await counts(),preRepend,"No notice before commit");
await db.query("UPDATE hoop_dm_private.participant_state SET declined_at=NULL WHERE conversation_id=$1 AND member_id=$2",[p,b]);
await db.exec("COMMIT");
assert.equal(await counts(),preRepend+1,"Fresh starter re-pends after clearing decline in same transaction");
assert.equal((await visible(b)).filter(row=>row.id===uid(23)&&row.notification_type==="dm2_request").length,1);
assert.equal((await visible(a)).filter(row=>row.id===uid(23)).length,0);
assert.equal((await visible(x)).filter(row=>row.id===uid(23)).length,0);
await db.query("UPDATE hoop_dm_private.participant_state SET declined_at=now() WHERE conversation_id=$1 AND member_id=$2",[p,b]);
await insert(24,p); assert.equal(await counts(),preRepend+1,"Unchanged decline stays dark");
await impersonate(a); await db.exec("BEGIN");
await db.query("INSERT INTO hoop_dm_private.messages(id,conversation_id,sender_id,body) VALUES($1,$2,$3,$4)",[uid(25),p,a,"Rolled back request"]);
await db.query("UPDATE hoop_dm_private.participant_state SET declined_at=NULL WHERE conversation_id=$1 AND member_id=$2",[p,b]);
await db.exec("ROLLBACK");
assert.equal(await counts(),preRepend+1,"Rolled-back source never emits a notice");
// A deferred event must not outlive or replace its source; re-evaluate
// bilateral privacy and sender session/assurance at execution time as well.
async function deferredCase(n,change,cleanup=async()=>{},sender=a){
 await impersonate(a);await db.exec("BEGIN");
 await db.query("INSERT INTO hoop_dm_private.messages(id,conversation_id,sender_id,body) VALUES($1,$2,$3,$4)",[uid(n),c,sender,"Original source"]);
 await change();
 await db.exec("COMMIT");
 assert.equal(await counts(),preRepend+1,"Rejected deferred source "+n+" emitted no notice");
 await cleanup();
}
await deferredCase(26,()=>db.query("DELETE FROM hoop_dm_private.messages WHERE id=$1",[uid(26)]));
await deferredCase(27,()=>db.query("UPDATE hoop_dm_private.messages SET body='Substituted text' WHERE id=$1",[uid(27)]));
await deferredCase(28,()=>db.query("UPDATE hoop_dm_private.messages SET sender_id=$1 WHERE id=$2",[b,uid(28)]));
await deferredCase(29,()=>db.query("INSERT INTO public.user_blocks VALUES($1,$2)",[b,a]),()=>db.exec("DELETE FROM public.user_blocks"));
await deferredCase(30,()=>db.query("UPDATE public.test_accounts SET good=false WHERE id=$1",[b]),()=>db.query("UPDATE public.test_accounts SET good=true WHERE id=$1",[b]));
await deferredCase(31,()=>db.query("UPDATE public.test_accounts SET session_ok=false WHERE id=$1",[a]),()=>db.query("UPDATE public.test_accounts SET session_ok=true WHERE id=$1",[a]));
await deferredCase(32,()=>db.query("UPDATE public.test_accounts SET mfa_ok=false WHERE id=$1",[a]),()=>db.query("UPDATE public.test_accounts SET mfa_ok=true WHERE id=$1",[a]));
await deferredCase(33,async()=>{},async()=>{},x);
await deferredCase(34,()=>db.query("UPDATE hoop_dm_private.conversations SET status='pending',started_by=$1 WHERE id=$2",[b,c]),()=>db.query("UPDATE hoop_dm_private.conversations SET status='accepted',started_by=$1 WHERE id=$2",[a,c]));
console.log("PASS fresh declined request re-pends at commit; rollback, deleted, mutated, foreign, blocked, frozen, session/MFA and changed conversation state do not emit");
console.log("PASS dark default, accepted text/request exact generic recipient, duplicate/replay, self/foreign deny, recipient mute/archive/hidden/declined, bilateral block/freeze, session/MFA, master opt-out, hidden source, pending resolution, immutable read marker only");
await db.close();