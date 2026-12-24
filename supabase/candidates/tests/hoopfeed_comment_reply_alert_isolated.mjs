// Disposable database only, synthetic principals, no provider/network.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const {PGlite}=await import(process.env.COMMENT_ALERT_PGLITE||'@electric-sql/pglite');
const db=new PGlite(), U=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const a=U(1), b=U(2), c=U(3), p=U(10), p2=U(11), parent=U(20), otherParent=U(21);
const digest=s=>createHash('sha256').update(s,'utf8').digest('hex');
await db.exec(`
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA hoop_dm_private;
CREATE SCHEMA hoopcheck_security; CREATE SCHEMA hoopcheck_deletion_private;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.fixture.uid',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT coalesce(nullif(current_setting('app.fixture.jwt',true),''),'{}')::jsonb $$;
CREATE TABLE auth.users(id uuid PRIMARY KEY,role text,is_anonymous boolean,banned_until timestamptz,email_confirmed_at timestamptz);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid,not_after timestamptz);
CREATE TABLE auth.mfa_factors(user_id uuid,status text);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid);
CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,account_type text,moderation_status text,is_adult boolean,profile_visibility text,notification_preferences jsonb);
CREATE TABLE public.admin_roles(user_id uuid,role text);
CREATE TABLE public.membership_authorizations(user_id uuid,plan text,status text,access_status text,current_period_end timestamptz);
CREATE TABLE public.follow_relationships(follower_id uuid,target_id uuid,target_type text);
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
CREATE TABLE public.feed_posts(id uuid PRIMARY KEY,author_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,status text,post_kind text,shared_post_id uuid,video_url text,expires_at timestamptz,community_visible boolean);
CREATE TABLE public.feed_post_comments(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),post_id uuid NOT NULL REFERENCES public.feed_posts(id) ON DELETE CASCADE,author_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,parent_id uuid,body text CHECK(char_length(body) BETWEEN 1 AND 1000),created_at timestamptz DEFAULT now(),UNIQUE(id,post_id),FOREIGN KEY(parent_id,post_id) REFERENCES public.feed_post_comments(id,post_id) ON DELETE SET NULL(parent_id));
CREATE TABLE public.user_preferences(user_id uuid PRIMARY KEY,notifications_enabled boolean);
CREATE TABLE public.feed_post_checks(id uuid PRIMARY KEY,post_id uuid REFERENCES public.feed_posts(id) ON DELETE CASCADE,user_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(post_id,user_id));
CREATE TABLE public.notifications(id uuid PRIMARY KEY,user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE,target_type text,target_id uuid,notification_type text,title text,body text,read_at timestamptz,created_at timestamptz DEFAULT now(),
CONSTRAINT notifications_notification_type_check CHECK (((notification_type = ANY (ARRAY['review'::text, 'rating'::text, 'update'::text, 'game_reminder'::text, 'group_request'::text, 'group_approved'::text, 'group_report'::text])) OR (notification_type = 'chat_message'::text) OR (notification_type = 'trust_score'::text) OR (notification_type = ANY (ARRAY['group_invitation'::text, 'group_channel_message'::text])) OR (notification_type = 'private_group_message'::text) OR (notification_type = 'new_follower'::text))),
CONSTRAINT notifications_target_type_check CHECK (((target_type = ANY (ARRAY['team'::text, 'coach'::text, 'league'::text, 'game'::text])) OR (target_type = 'conversation'::text) OR (target_type = ANY (ARRAY['group_invite'::text, 'group_discussion'::text])) OR (target_type = 'private_group_event'::text) OR (target_type = 'follow_event'::text))),
CONSTRAINT hoopchat_notification_pair_check CHECK ((target_type='conversation')=(notification_type='chat_message')));

GRANT SELECT,INSERT,DELETE ON public.feed_post_checks TO authenticated;
ALTER TABLE public.feed_post_checks ENABLE ROW LEVEL SECURITY;
CREATE POLICY signed_check ON public.feed_post_checks FOR ALL TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
GRANT SELECT,UPDATE ON public.notifications TO authenticated;
CREATE POLICY own_notice_select ON public.notifications FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE POLICY own_notice_update ON public.notifications FOR UPDATE TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
ALTER TABLE public.feed_post_comments ENABLE ROW LEVEL SECURITY;
GRANT SELECT,DELETE ON public.feed_post_comments TO authenticated;
GRANT SELECT,INSERT ON public.feed_post_comments TO service_role;
CREATE POLICY comment_read ON public.feed_post_comments FOR SELECT TO authenticated USING(true);
CREATE POLICY comment_delete ON public.feed_post_comments FOR DELETE TO authenticated USING(author_id=auth.uid());
`);
// Explicit paths permit separately held exact prerequisites during review.
// Once merged, defaults resolve to the actual sibling candidates.
const read=f=>fs.readFileSync(f,'utf8');
const checkFile=process.env.CHECK_CANDIDATE||new URL('../hoopfeed_check_alert_dark_review_only.sql',import.meta.url);
const receiptFile=process.env.RECEIPT_CANDIDATE||new URL('../hoopfeed_text_comment_receipt_dark_review_only.sql',import.meta.url);
const helpersFile=process.env.RECEIPT_HELPERS||new URL('./hoopfeed_text_receipt_fixture_helpers.sql',import.meta.url);
const check=read(checkFile), receipt=read(receiptFile);
assert.equal(digest(check),'47caafbbdc0d2443d0019045a19c95264347268c741adccb2df10e88b19a99c5');
assert.equal(digest(receipt),'daa268cbd7a0695accf43210f85885efde465b7cbe022cb8ec189d6891a199aa');
await db.exec(read(helpersFile));
await db.exec("CREATE TRIGGER hoopfeed_comment_parent_guard BEFORE INSERT OR UPDATE OF parent_id,post_id ON public.feed_post_comments FOR EACH ROW EXECUTE FUNCTION public.hoopfeed_validate_comment_parent()");
await db.exec(check.replace(/ROLLBACK;\s*$/,'COMMIT;'));
await db.exec(receipt.replace(/ROLLBACK;\s*$/,'COMMIT;'));
const candidate=read(new URL('../hoopfeed_comment_reply_alert_dark_review_only.sql',import.meta.url));
await db.exec(candidate);
assert.equal((await db.query("select to_regnamespace('hoopfeed_comment_alert_private') IS NULL ok")).rows[0].ok,true,'review rollback exact');
await db.exec(candidate.replace(/ROLLBACK;\s*$/,'COMMIT;'));
for(const [i,id] of [[1,a],[2,b],[3,c]]){
 await db.query("insert into auth.users values($1,'authenticated',false,null,now())",[id]);
 await db.query("insert into auth.sessions values($1,$2,null)",[U(100+i),id]);
 await db.query("insert into public.profiles values($1,'player','normal',true,'public','{\"hoopfeed_activity\":true}')",[id]);
 await db.query("insert into public.membership_authorizations values($1,'pro','active','active',null)",[id]);
 await db.query("insert into public.user_preferences values($1,true)",[id]);
}
for(const id of [p,p2]) await db.query("insert into public.feed_posts values($1,$2,'approved','discussion',null,null,null,true)",[id,b]);
await db.query("insert into public.feed_post_comments(id,post_id,author_id,body) values($1,$2,$3,'parent')",[parent,p,c]);
await db.query("insert into public.feed_post_comments(id,post_id,author_id,body) values($1,$2,$3,'unrelated parent')",[otherParent,p2,c]);
await db.query("insert into public.notifications(id,user_id,target_type,target_id,notification_type,title,body) values($1,$2,'team',$3,'review','preserve me','independent')",[U(90),b,U(99)]);
async function principal(actor,role='authenticated',session=null,aal='aal1'){
 await db.exec('RESET ROLE');
 const idx=[a,b,c].indexOf(actor);
 await db.query("SELECT set_config('app.fixture.uid',$1,false),set_config('app.fixture.jwt',$2,false)",[actor??'',JSON.stringify({role,session_id:session??U(101+idx),aal,is_anonymous:false})]);
 await db.exec('SET ROLE '+role);
}
async function rpc(role,actor,sql,args=[],options={}){
 await principal(actor,role,options.session,options.aal);
 try{return (await db.query(sql,args)).rows[0]?.value;}
 finally{await db.exec('RESET ROLE');}
}
const grant=(actor,kind,enabled=true)=>rpc('authenticated',actor,'select public.hoopfeed_comment_alert_consent($1,$2) value',[kind,enabled]);
const checkGrant=actor=>rpc('authenticated',actor,'select public.hoopfeed_check_alert_consent(true) value');
const begin=(actor,text,post=p,reply=null)=>rpc('authenticated',actor,'select public.hoopfeed_begin_text_comment_moderation($1,$2,$3) value',[post,reply,digest(text)]);
const record=(claim,actor,text)=>rpc('service_role',null,'select public.hoopfeed_record_text_comment_clean($1,$2,$3,$4) value',[claim,actor,digest(text),digest('proof:'+text)]);
const publish=(actor,claim,text)=>rpc('authenticated',actor,'select public.hoopfeed_publish_text_comment_receipt($1,$2) value',[claim,text]);
async function send(text,post=p,reply=null,actor=a){const claim=await begin(actor,text,post,reply);assert.ok(claim,'claim');assert.equal(await record(claim,actor,text),true);const row=await publish(actor,claim,text);assert.ok(row?.id,'publish');return {row,claim};}
const notices=async()=> (await db.query("select * from public.notifications where notification_type in ('feed_post_comment','feed_post_reply') order by created_at,id")).rows;
async function visible(actor,aal='aal1'){
 await principal(actor,'authenticated',null,aal);
 try{return (await db.query("select * from public.notifications where notification_type in ('feed_post_comment','feed_post_reply') order by created_at,id")).rows;}
 finally{await db.exec('RESET ROLE');}
}
assert.equal(await grant(b,'comment'),false);
await db.exec('update hoopfeed_text_receipt_private.policy set enabled=true');
await send('dark');assert.equal((await notices()).length,0);
await db.exec('update hoopfeed_comment_alert_private.config set comment_enabled=true');
await send('legacy profile true is not consent');assert.equal((await notices()).length,0);
await db.exec('update hoopfeed_check_alert_private.config set enabled=true');
assert.equal(await checkGrant(b),true);
await send('Check consent is not comment consent');assert.equal((await notices()).length,0);
assert.equal(await grant(b,'comment'),true);assert.equal(await grant(c,'reply'),false);
const top=await send('top-level genuine comment');
let rows=await notices();assert.equal(rows.length,1);assert.equal(rows[0].user_id,b);assert.equal(rows[0].target_id,p);
assert.equal(rows[0].notification_type,'feed_post_comment');assert.equal(rows[0].body,'Open HoopFeed to view your activity.');
assert.notEqual(rows[0].id,top.row.id);assert.equal((await visible(b)).length,1);assert.equal((await visible(a)).length,0);assert.equal((await visible(c)).length,0);
assert.deepEqual(await publish(a,top.claim,'top-level genuine comment'),top.row);assert.equal((await notices()).length,1);
await send('reply dark',p,parent);assert.equal((await notices()).length,1);
await db.exec('update hoopfeed_comment_alert_private.config set reply_enabled=true');
await send('reply needs own consent',p,parent);assert.equal((await notices()).length,1);
assert.equal(await grant(c,'reply'),true);
const reply=await send('genuine reply',p,parent);
rows=await notices();assert.equal(rows.length,2);assert.equal(rows.filter(r=>r.user_id===b).length,1);assert.equal(rows.filter(r=>r.user_id===c&&r.notification_type==='feed_post_reply').length,1);
assert.equal((await visible(c)).length,1);assert.equal((await visible(b)).length,1);
await send('self reply',p,parent,c);assert.equal((await notices()).length,2);
await principal(null,'service_role');await db.query("insert into public.feed_post_comments(post_id,author_id,body) values($1,$2,'legacy service direct')",[p,a]);await db.exec('RESET ROLE');
assert.equal((await notices()).length,2,'legacy service insert without signed receipt is not delivered');
await principal(c,'authenticated');
await assert.rejects(db.query("update public.notifications set title='forged' where id=$1",[rows.find(r=>r.user_id===c).id]));
await db.exec('RESET ROLE');
await db.query("insert into hoopcheck_deletion_private.frozen_accounts values($1)",[c]);assert.equal((await visible(c)).length,0);
await db.exec('delete from hoopcheck_deletion_private.frozen_accounts');
await db.query("insert into auth.mfa_factors values($1,'verified')",[c]);assert.equal((await visible(c)).length,0);assert.equal((await visible(c,'aal2')).length,1);
await db.exec('delete from auth.mfa_factors');
await db.query("update auth.sessions set not_after=now()-interval '1 second' where user_id=$1",[c]);assert.equal((await visible(c)).length,0);
await db.query("update auth.sessions set not_after=null where user_id=$1",[c]);
await db.query("update public.membership_authorizations set status='expired' where user_id=$1",[b]);assert.equal((await visible(b)).length,0);
await db.query("update public.membership_authorizations set status='active' where user_id=$1",[b]);
await db.query("update hoopfeed_text_receipt_private.claim set expires_at=now()-interval '1 second' where id=$1",[top.claim]);
assert.equal(await rpc('service_role',null,'select public.hoopfeed_expire_text_comment_receipts($1) value',[100]),1);
assert.equal((await visible(b)).length,1,'source mapping persists across receipt-only expiry while exact material remains readable');
await principal(a,'authenticated');await db.query("insert into public.feed_post_checks(id,post_id,user_id) values($1,$2,$3)",[U(80),p,a]);await db.exec('RESET ROLE');
await principal(b,'authenticated');assert.equal((await db.query("select count(*)::int n from public.notifications where notification_type='feed_post_check'")).rows[0].n,1,'existing Check policy preserved');await db.exec('RESET ROLE');
await db.query("insert into public.user_blocks values($1,$2)",[c,a]);assert.equal((await visible(c)).length,0);assert.equal((await notices()).length,1);
await db.exec('delete from public.user_blocks');assert.equal((await visible(c)).length,0,'unblock alone does not restore old reply');
const again=await send('reply after unblock',p,parent);assert.equal((await notices()).length,2);
await db.query("delete from public.feed_post_comments where id=$1",[parent]);assert.equal((await notices()).length,1,'parent delete retires replies, detached comments remain');
assert.equal((await db.query('select parent_id from public.feed_post_comments where id=$1',[again.row.id])).rows[0].parent_id,null);
assert.equal(await grant(b,'comment',false),false);assert.equal((await notices()).length,0);
await principal(b,'authenticated');assert.equal((await db.query("select count(*)::int n from public.notifications where notification_type='feed_post_check'")).rows[0].n,1,'comment opt-out preserves Check notice');await db.exec('RESET ROLE');
assert.equal(await grant(b,'comment'),true);
const withdrawn=await send('withdrawn source',p2);assert.equal((await notices()).length,1);
await db.query("update public.feed_posts set status='pending' where id=$1",[p2]);assert.equal((await notices()).length,0);
await db.query("update public.feed_posts set status='approved' where id=$1",[p2]);assert.equal((await notices()).length,0,'old derivative does not resurrect');
await send('actor erasure source',p2);assert.equal((await notices()).length,1);
await db.query('delete from public.profiles where id=$1',[a]);assert.equal((await notices()).length,0,'actor erasure retires other-account derivative');
assert.equal((await db.query("select count(*)::int n from public.notifications where id=$1",[U(90)])).rows[0].n,1);
await principal(b,'authenticated');await assert.rejects(db.query("select * from hoopfeed_comment_alert_private.source"));await db.exec('RESET ROLE');
await db.close();console.log('PASS: exact prerequisite composition; dark, separate consent, signed receipt only; top-level/reply/self/legacy/duplicate; owner/block/MFA/revocation/expiry, parent/post/actor retirement, Check and unrelated notice preservation');
