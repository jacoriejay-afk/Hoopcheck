import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";

const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
const u=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");

test("comment attachment scope uses exact runtime and rollback is data-neutral",async()=>{
 const db=new PGlite();
 try{
  // Synthetic auth helpers only. Install the exact existing Checks migration
  // and the candidate; never clone production data or connect to production.
  await db.exec(`CREATE ROLE authenticated; CREATE ROLE anon; CREATE ROLE service_role;
    CREATE SCHEMA auth; CREATE SCHEMA private; CREATE SCHEMA hoopcheck_security;
    GRANT USAGE ON SCHEMA auth,private,hoopcheck_security TO authenticated;
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('fixture.actor',true),'')::uuid$$;
    CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.active',true)='yes'$$;
    CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.mfa',true)='yes'$$;
    CREATE FUNCTION private.post16_account_interaction_allowed(other uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT other IS NOT NULL AND other::text IS DISTINCT FROM current_setting('fixture.blocked',true)$$;
    CREATE TABLE public.profiles(id uuid primary key,moderation_status text,is_adult boolean,account_type text);
    CREATE TABLE public.fixture_membership_authorizations(user_id uuid,plan text,status text,current_period_end timestamptz,access_status text);
    CREATE VIEW public.membership_authorizations WITH(security_invoker=true) AS SELECT * FROM public.fixture_membership_authorizations;
    GRANT SELECT ON public.membership_authorizations TO authenticated;
    CREATE FUNCTION public.can_use_unified_hoopfeed() RETURNS boolean LANGUAGE sql STABLE AS $feed$
      SELECT EXISTS(SELECT 1 FROM public.membership_authorizations m WHERE m.user_id=auth.uid() AND m.plan IN ('pro','premium')
         AND m.status='active' AND m.access_status='active' AND (m.current_period_end IS NULL OR m.current_period_end>now())) $feed$;
    CREATE TABLE public.feed_posts(id uuid primary key,author_id uuid,status text,expires_at timestamptz,post_kind text not null default 'discussion');
    CREATE TABLE public.feed_post_comments(id uuid primary key,post_id uuid,author_id uuid,parent_id uuid,body text,created_at timestamptz);
    CREATE TABLE public.feed_post_archives(user_id uuid,post_id uuid);
    CREATE TABLE public.hoop_group_posts(id uuid primary key,channel_id uuid,author_id uuid,reply_to_id uuid,was_reply boolean,moderation_status text,body text,created_at timestamptz);
    CREATE TABLE public.team_fan_group_posts(id uuid primary key,author_id uuid,status text);
    CREATE TABLE public.team_fan_group_comments(id uuid primary key,post_id uuid,author_id uuid,body text,created_at timestamptz);
    CREATE TABLE public.fan_feed_posts(id uuid primary key,author_id uuid);
    CREATE TABLE public.fan_feed_comments(id uuid primary key,post_id uuid,author_id uuid,body text,created_at timestamptz);
    CREATE FUNCTION public.can_view_fan_feed_post(id uuid) RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.viewer',true)='yes'$$;
    DO $body$ DECLARE t text; BEGIN
     FOREACH t IN ARRAY ARRAY['profiles','fixture_membership_authorizations','feed_posts','feed_post_comments','feed_post_archives','hoop_group_posts','team_fan_group_posts','team_fan_group_comments','fan_feed_posts','fan_feed_comments'] LOOP
         EXECUTE pg_catalog.format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
         EXECUTE pg_catalog.format('GRANT SELECT ON public.%I TO authenticated',t);
         EXECUTE pg_catalog.format('CREATE POLICY ordinary_viewer ON public.%I TO authenticated USING (current_setting(''fixture.viewer'',true)=''yes'')',t);
     END LOOP;
    END $body$;
    ALTER TABLE public.feed_post_comments FORCE ROW LEVEL SECURITY;
    CREATE POLICY exact_comment_visibility ON public.feed_post_comments AS RESTRICTIVE FOR SELECT TO authenticated
      USING(id::text IS DISTINCT FROM current_setting('fixture.hidden_comment',true));
    INSERT INTO profiles VALUES ('${u(1)}','normal',true,'player'),('${u(2)}','normal',true,'fan'),('${u(3)}','normal',true,'player'),('${u(4)}','normal',true,'coach');
    INSERT INTO fixture_membership_authorizations VALUES ('${u(1)}','premium','active',NULL,'active');
    INSERT INTO feed_posts VALUES ('${u(5)}','${u(3)}','approved',NULL,'discussion'),
       ('${u(6)}','${u(3)}','approved',NULL,'discussion'),('${u(7)}','${u(3)}','pending',NULL,'discussion'),
       ('${u(8)}','${u(3)}','approved',now()-interval '1 min','discussion'),
       ('${u(9)}','${u(3)}','approved',now()+interval '1 min','story');
    INSERT INTO feed_post_comments VALUES ('${u(10)}','${u(5)}','${u(4)}',NULL,'exact parent',now()),('${u(11)}','${u(6)}','${u(3)}',NULL,'different parent',now());
  `);
  await db.exec(read("supabase/migrations/20261217090030_standard_comment_checks_and_exact_links.sql"));
  await db.exec(read("supabase/candidates/hoopfeed_comment_attachment_target_review_only.sql"));
  const exec=(sql,values)=>db.query(sql,values).then(result=>result.rows);
  const setting=(name,value)=>exec("select set_config($1,$2,false)",[name,value]);
  const target=(post,parent)=>exec("select public.hoopfeed_comment_attachment_target($1,$2) allowed",[post==null?null:u(post),parent==null?null:u(parent)]).then(x=>x[0].allowed);
  const signature="public.hoopfeed_comment_attachment_target(uuid,uuid)";
  const privilege=(role)=>exec("select has_function_privilege($1,$2,'execute') allowed",[role,signature]).then(x=>x[0].allowed);
  assert.equal(await privilege("authenticated"),true);
  for(const role of ["anon","service_role"])assert.equal(await privilege(role),false);
  await db.exec("SET ROLE authenticated; SET fixture.viewer='yes'; SET fixture.active='yes'; SET fixture.mfa='yes';");
  await setting("fixture.actor",u(1));
  assert.equal(await target(5,null),true);
  assert.equal(await target(5,10),true);
  for(const [post,parent] of [[null,null],[5,11],[5,12],[6,10],[7,null],[8,null],[9,null]])assert.equal(await target(post,parent),false);
  for(const [key,value,restore] of [["fixture.viewer","no","yes"],["fixture.mfa","no","yes"],["fixture.active","no","yes"],
   ["fixture.actor",u(2),u(1)],["fixture.blocked",u(3),""],["fixture.blocked",u(4),""],["fixture.hidden_comment",u(10),""]]){
     await setting(key,value);assert.equal(await target(5,10),false,key);await setting(key,restore);
  }
  await db.exec(`RESET ROLE; INSERT INTO public.feed_post_archives VALUES ('${u(1)}','${u(5)}'); SET ROLE authenticated;`);
  assert.equal(await target(5,null),false);
  assert.equal(await target(5,10),false);
  await db.exec("RESET ROLE; DELETE FROM public.feed_post_archives; SET ROLE authenticated;");
  assert.equal(await target(5,10),true);
  // The candidate rollback must preserve existing exact links and content.
  await db.exec("RESET ROLE;");
  await db.exec(read("supabase/candidates/hoopfeed_comment_attachment_target_rollback_review_only.sql"));
  const removed=await exec("select to_regprocedure($1)::text gone",[signature]);
  assert.equal(removed[0].gone,null);
  await db.exec("SET ROLE authenticated;");
  const rows=await exec("select * from public.hoopfeed_exact_comment($1,$2)",[u(5),u(10)]);
  assert.equal(rows[0].body,"exact parent");
 }finally{await db.close();}
});
