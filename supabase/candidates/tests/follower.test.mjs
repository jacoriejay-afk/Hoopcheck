import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
const sql=readFileSync(new URL("../hoopcheck_follower_alert_review_only.sql",import.meta.url),"utf8");
const id=(n)=>"11111111-1111-4111-8111-"+String(n).padStart(12,"0");
test("only eligible recipients see one notice per new follow; opt-out, visibility and blocks hold",async()=>{
 const {PGlite}=await import(process.env.FOLLOW_ALERT_PGLITE);
 const db=new PGlite();
 try{
 await db.exec(`
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
 CREATE SCHEMA auth; CREATE SCHEMA hoopcheck_deletion_private; CREATE SCHEMA hoopcheck_security;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('fixture.owner',true),'')::uuid $$;
 CREATE FUNCTION hoopcheck_deletion_private.active_caller_session() RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('fixture.active',true)='yes' $$;
 CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql AS $$ SELECT current_setting('fixture.mfa',true)='yes' $$;
 GRANT USAGE ON SCHEMA auth TO authenticated;
 CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
 CREATE TABLE public.profiles(id uuid PRIMARY KEY, profile_visibility text, moderation_status text, account_type text,notification_preferences jsonb NOT NULL DEFAULT '{"new_follower":true}'::jsonb);
 CREATE TABLE public.user_preferences(user_id uuid PRIMARY KEY, notifications_enabled boolean);
 CREATE TABLE public.user_blocks(blocker_id uuid, blocked_id uuid);
 CREATE TABLE public.follow_relationships(id uuid PRIMARY KEY,follower_id uuid,target_type text,target_id uuid,UNIQUE(follower_id,target_type,target_id));
 CREATE TABLE public.notifications(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),user_id uuid,target_type text,target_id uuid,notification_type text,title text,body text,created_at timestamptz DEFAULT now(),read_at timestamptz,
  CONSTRAINT notifications_target_type_check CHECK(target_type IN ('team','conversation','private_group_event')),
  CONSTRAINT notifications_notification_type_check CHECK(notification_type IN ('review','chat_message','private_group_message')));
 ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
 CREATE POLICY owned ON public.notifications FOR ALL TO authenticated USING (user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
 GRANT SELECT, UPDATE ON public.notifications TO authenticated;
 GRANT INSERT ON public.follow_relationships TO authenticated;
 INSERT INTO public.profiles(id,profile_visibility,moderation_status,account_type) VALUES ('${id(1)}','public','normal','player'),('${id(2)}','public','normal','player'),('${id(3)}','public','normal','fan'),('${id(4)}','private','normal','player'),('${id(5)}','public','normal','player'),('${id(6)}','public','normal','player'),('${id(7)}','public','normal','player');
 UPDATE public.profiles SET notification_preferences=jsonb_build_object('new_follower',false) WHERE id='${id(6)}';
 UPDATE public.profiles SET notification_preferences=jsonb_build_object('new_follower','bad') WHERE id='${id(7)}';
 INSERT INTO public.user_preferences VALUES ('${id(1)}',true),('${id(2)}',true),('${id(3)}',false),('${id(4)}',true);
 `);
 await db.exec(sql);
 const actor=async(n,mfa="yes")=>db.exec(`RESET ROLE; SELECT set_config('fixture.owner','${id(n)}',false),set_config('fixture.active','yes',false),set_config('fixture.mfa','${mfa}',false); SET ROLE authenticated;`);
 const follow=async(edge,a,b,t="player")=>db.exec(`INSERT INTO public.follow_relationships VALUES ('${id(edge)}','${id(a)}','${t}','${id(b)}') ON CONFLICT DO NOTHING`);
 const count=async()=> Number((await db.query("SELECT count(*) AS n FROM public.notifications")).rows[0].n);
 await actor(1);await follow(10,1,2);await actor(2);assert.equal(await count(),0,"default off and no backfill");
 await db.exec("RESET ROLE; DELETE FROM public.follow_relationships; UPDATE hoopcheck_follow_alert_private.config SET enabled=true");
 await actor(1);await follow(10,1,2);await follow(11,1,2);await follow(12,1,3,"fan");await follow(13,1,4);await follow(14,1,5);await follow(17,1,6);await follow(18,1,7);
 assert.equal(await count(),0,"sender cannot read recipient alert");
 await actor(3);assert.equal(await count(),0,"outsider and opt-out receive nothing");
 await actor(4);assert.equal(await count(),0,"private profile receives no notice via this path");
 await actor(5);assert.equal(await count(),1,"missing preference row uses in-app defaults");
 await actor(6);assert.equal(await count(),0,"per-topic opt-out suppresses alerts even with global default on");
 await actor(7);assert.equal(await count(),0,"malformed per-topic preference fails closed");
 await actor(2);
 assert.deepEqual((await db.query("SELECT target_id,notification_type,title,body FROM public.notifications")).rows,[{target_id:id(10),notification_type:"new_follower",title:"New follower",body:"You have a new follower on HoopCheck."}]);
 await db.exec("UPDATE public.notifications SET read_at=now() WHERE target_type='follow_event'");
 assert.equal(Number((await db.query("SELECT count(*) AS n FROM public.notifications WHERE read_at IS NOT NULL")).rows[0].n),1);
 await assert.rejects(db.exec("UPDATE public.notifications SET target_id='11111111-1111-4111-8111-000000000005' WHERE target_type='follow_event'"),/immutable/i);
 await assert.rejects(db.exec(`INSERT INTO public.notifications(user_id,target_type,target_id,notification_type,title,body) VALUES ('${id(2)}','follow_event','${id(20)}','new_follower','New follower','You have a new follower on HoopCheck.')`),/permission denied/i);
 await db.exec(`RESET ROLE; UPDATE public.profiles SET notification_preferences=jsonb_build_object('new_follower',false) WHERE id='${id(2)}'`);
 await actor(2);assert.equal(await count(),0,"per-topic opt-out hides an existing alert");
 await db.exec(`RESET ROLE; UPDATE public.profiles SET notification_preferences=jsonb_build_object('new_follower',true) WHERE id='${id(2)}'`);
 await actor(2);assert.equal(await count(),1,"re-enable respects the existing visible relationship");
 await db.exec(`RESET ROLE; INSERT INTO public.user_blocks VALUES ('${id(2)}','${id(1)}')`);
 await actor(2);assert.equal(await count(),0,"existing alert disappears on bilateral block");
 await db.exec(`RESET ROLE; DELETE FROM public.follow_relationships WHERE id='${id(10)}'; DELETE FROM public.notifications`);
 await actor(1);await follow(15,1,2);await actor(2);assert.equal(await count(),0,"blocked follow produces no event");
 await db.exec("RESET ROLE; DELETE FROM public.user_blocks; DELETE FROM public.follow_relationships");
 await actor(1,"no");await follow(16,1,2);await actor(2);assert.equal(await count(),0,"unsatisfied MFA produces no event");
 }finally{await db.close();}
});
