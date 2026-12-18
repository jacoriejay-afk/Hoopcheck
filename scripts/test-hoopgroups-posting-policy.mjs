import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { canPostInGroupCategory } from "../lib/hoopgroups/posting-role.ts";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const roleSql = read("../supabase/candidates/hoopgroups_posting_roles_review_only.sql");
const scanSql = read("../supabase/candidates/hoopgroups_text_auto_moderation_review_only.sql");
const id = n => "11111111-1111-4111-8111-"+String(n).padStart(12,"0");

test("the ordinary web and iPhone composer, Reply, and queued writes all check category", () => {
  const web = read("../app/hoopgroups/page.tsx"), mobile=read("../apps/mobile/components/HoopGroupsChannels.tsx");
  assert.match(web, /!scope \|\| !joined \|\| !roleCanPost/);
  assert.match(web, /joined && channel && roleCanPost && <form/);
  assert.match(web, /roleCanPost&&repliesEnabled&&post.moderation_status==="approved"/);
  assert.match(mobile, /!member \|\| !roleCanPost/);
  assert.match(mobile, /queueScope = member && roleCanPost && channel/);
  assert.match(mobile, /composerVisible=Boolean\(selected&&member&&roleCanPost/);
  assert.match(mobile, /approved && repliesEnabled && roleCanPost/);
  assert.match(roleSql,/AS RESTRICTIVE FOR INSERT TO authenticated/);
  assert.doesNotMatch(roleSql,/ON public\.hoop_group_posts[^;]*FOR SELECT|UPDATE public\.hoop_group_posts/i);
});

test("disposable SQL enforces same-role discussion, then approves clean opted-in text or rejects flagged text", async () => {
  const pgliteUrl = process.env.HOOPGROUPS_POLICY_PGLITE;
  assert.ok(pgliteUrl?.startsWith("file://"),"Point at the isolated local PGlite module");
  const { PGlite }=await import(pgliteUrl);
  const db=new PGlite();
  try{
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
      CREATE SCHEMA auth; CREATE SCHEMA hoopcheck_deletion_private;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT NULLIF(current_setting('fixture.uid',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO authenticated;
      CREATE TABLE auth.users (id uuid PRIMARY KEY, role text, email_confirmed_at timestamptz, banned_until timestamptz);
      CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
      CREATE TABLE public.profiles (id uuid PRIMARY KEY,account_type text,moderation_status text,is_adult boolean);
      CREATE TABLE public.hoop_group_spaces (id uuid PRIMARY KEY,category text,visibility text);
      CREATE TABLE public.hoop_group_channels (id uuid PRIMARY KEY,space_id uuid,visibility text);
      CREATE TABLE public.hoop_group_members (space_id uuid,user_id uuid,PRIMARY KEY (space_id,user_id));
      CREATE TABLE public.hoop_group_posts (id uuid PRIMARY KEY,channel_id uuid,author_id uuid,body text,
        moderation_status text NOT NULL DEFAULT 'pending',created_at timestamptz DEFAULT now(),posting_slot bigint,
        reply_to_id uuid,was_reply boolean NOT NULL DEFAULT false);
      ALTER TABLE public.hoop_group_posts ENABLE ROW LEVEL SECURITY;
      GRANT INSERT ON public.hoop_group_posts TO authenticated;
      CREATE POLICY fixture_member_pending ON public.hoop_group_posts FOR INSERT TO authenticated
        WITH CHECK (author_id=(SELECT auth.uid()) AND moderation_status='pending');
    `);
    const roles=["player","fan","coach","agent","scout","manager","club_admin","admin",null];
    for(const [i,role] of roles.entries()){
      await db.query("INSERT INTO auth.users VALUES ($1,'authenticated',now(),NULL)",[id(i+1)]);
      await db.query("INSERT INTO public.profiles VALUES ($1,$2,'normal',true)",[id(i+1),role]);
    }
    const cats=["players","fans","coaches","agents","global","womens","players"];
    for(const [i,cat] of cats.entries()){
      await db.query("INSERT INTO public.hoop_group_spaces VALUES ($1,$2,$3)",[id(21+i),cat,i===6?"private":"public"]);
      await db.query("INSERT INTO public.hoop_group_channels VALUES ($1,$2,$3)",[id(41+i),id(21+i),i===6?"private":"public"]);
      for(const j of roles.keys())if(!(j===0&&i===5))await db.query("INSERT INTO public.hoop_group_members VALUES ($1,$2)",[id(21+i),id(j+1)]);
    }
    await db.exec(roleSql);
    for (const role of roles) for (const category of new Set(cats)) {
      const exact = await db.query("SELECT hoopgroups_posting_private.role_matches($1,$2) AS ok",[role,category]);
      assert.equal(exact.rows[0].ok,canPostInGroupCategory(role||"",category),`${role}:${category}`);
    }
    const insert=async(actor,channel,number,options={})=>{
      await db.query("SELECT set_config('fixture.uid',$1,false)",[id(actor)]);
      await db.exec("SET ROLE authenticated");
      try { await db.query("INSERT INTO public.hoop_group_posts(id,channel_id,author_id,body,moderation_status,reply_to_id,was_reply) VALUES ($1,$2,$3,$4,$5,$6,$7)",[id(number),id(channel),id(options.author??actor),options.body??"Box out.",options.status??"pending",options.reply??null,Boolean(options.reply)]);}
      finally { await db.exec("RESET ROLE"); }
    };
    await assert.rejects(insert(2,41,80),/row.level security/i);
    await assert.rejects(insert(1,42,81,{reply:id(1)}),/row.level security/i);
    await assert.rejects(insert(1,46,82),/row.level security/i); // nonmember
    await assert.rejects(insert(8,41,83),/row.level security/i); // staff role no override
    await assert.rejects(insert(1,41,84,{author:2}),/row.level security/i);
    await assert.rejects(insert(1,41,85,{status:"approved"}),/row.level security/i);
    await assert.rejects(insert(9,45,86),/row.level security/i);
    await insert(4,44,87); await insert(5,44,88); await insert(2,46,89);
    await db.exec(scanSql);
    await db.exec("SELECT * FROM public.claim_hoop_group_text_scan(5)"); // default off
    assert.equal((await db.query("SELECT * FROM public.claim_hoop_group_text_scan(5)")).rows.length,0);
    await db.query("INSERT INTO hoopgroups_text_scan_private.space_opt_in(space_id) VALUES ($1),($2),($3)",[id(21),id(22),id(27)]);
    await db.exec("UPDATE hoopgroups_text_scan_private.control SET enabled=true");
    await insert(1,41,91,{body:"Practice\n• Box out."});
    await insert(2,42,92);
    await insert(1,47,93);
    assert.deepEqual((await db.query("SELECT moderation_status FROM public.hoop_group_posts WHERE id IN ($1,$2,$3) ORDER BY id",[id(91),id(92),id(93)])).rows.map(x=>x.moderation_status),["pending","pending","pending"]);
    const claims=(await db.query("SELECT * FROM public.claim_hoop_group_text_scan(5)")).rows;
    assert.deepEqual(claims.map(x=>x.post_id).sort(),[id(91),id(92)]);
    const decide=(row,result)=>db.query("SELECT public.decide_hoop_group_text_scan($1,$2,$3,$4,'omni-moderation-latest') AS state",
      [row.post_id,row.lease_id,createHash("sha256").update(row.body).digest("hex"),result]);
    const first=claims.find(row=>row.post_id===id(91)), second=claims.find(row=>row.post_id===id(92));
    await db.query("UPDATE public.profiles SET account_type='fan' WHERE id=$1",[id(1)]);
    assert.equal((await decide(first,"approved")).rows[0].state,"stale");
    await db.query("UPDATE public.profiles SET account_type='player' WHERE id=$1",[id(1)]);
    assert.equal((await decide(first,"approved")).rows[0].state,"approved");
    assert.equal((await decide(second,"flagged")).rows[0].state,"flagged");
    assert.deepEqual((await db.query("SELECT moderation_status FROM public.hoop_group_posts WHERE id IN ($1,$2,$3) ORDER BY id",[id(91),id(92),id(93)])).rows.map(x=>x.moderation_status),["approved","rejected","pending"]);
  } finally{await db.close();}
});
