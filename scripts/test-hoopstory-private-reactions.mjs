import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
const { PGlite } = await import(process.env.STORY_REACTION_PGLITE || "@electric-sql/pglite");
const db = new PGlite();
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const [author, viewer, other, outsider, photo, expired, held, reshared, wrongPhoto, video, community] = Array.from({ length: 11 }, (_, i) => id(i + 1));
const value = async (q, ...a) => Object.values((await db.query(q, a)).rows[0])[0];
const react = (post = photo, kind = "check", set = null) => value("select private.story_reaction_viewer($1,$2,$3)", post, kind, set);
const counts = (post = photo) => value("select private.story_reaction_author_counts($1)", post);
const deny = fn => assert.rejects(fn, { code: "42501" });
const signIn = async who => { await db.exec("reset role"); await db.query("select set_config('test.actor',$1,false)", [who]); await db.exec("set role authenticated"); };
const owner = () => db.exec("reset role");
try {
  await db.exec("create role anon;create role authenticated;create role service_role bypassrls; create schema auth;create schema private;create schema hoopcheck_security;");
  await db.exec("create table auth.users(id uuid primary key);\ncreate function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.actor',true),'')::uuid $$;\ncreate table public.profiles(id uuid primary key,account_type text);\ncreate table public.follow_relationships(follower_id uuid,target_id uuid,target_type text);\ncreate table public.user_blocks(blocker_id uuid,blocked_id uuid);\ncreate table public.feed_post_archives(user_id uuid,post_id uuid);\nalter table public.feed_post_archives enable row level security;\ncreate policy archive_own on public.feed_post_archives for select to authenticated using (user_id=auth.uid());\ncreate table public.feed_posts(id uuid primary key,author_id uuid,post_kind text,status text,community_visible boolean,expires_at timestamptz,shared_post_id uuid,video_url text,image_url text,image_urls jsonb);\ncreate function public.confirm_active_account_session() returns boolean language sql stable as $$select auth.uid() is not null and coalesce(current_setting('test.session',true),'yes')='yes'$$;\ncreate function hoopcheck_security.mfa_satisfied() returns boolean language sql stable as $$select coalesce(current_setting('test.mfa',true),'yes')='yes'$$;\ncreate function public.can_use_unified_hoopfeed() returns boolean language sql stable as $$select coalesce(current_setting('test.entitled',true),'yes')='yes'$$;\ncreate function public.is_current_user_admin_or_moderator() returns boolean language sql stable as $$select false$$;\ncreate function private.post16_account_interaction_allowed(p_target uuid) returns boolean language sql stable security definer set search_path='' as $$select auth.uid() is not null and not exists(select from public.user_blocks b where (b.blocker_id=auth.uid() and b.blocked_id=p_target) or (b.blocker_id=p_target and b.blocked_id=auth.uid()))$$;");
  await db.exec("create or replace function private.hoopfeed_can_read_author(p_author_id uuid)\nreturns boolean language sql stable security definer set search_path = ''\nas $$\n  select auth.uid() is not null\n    and not exists (\n      select 1 from public.user_blocks block\n      where (block.blocker_id = auth.uid() and block.blocked_id = p_author_id)\n         or (block.blocker_id = p_author_id and block.blocked_id = auth.uid())\n    )\n    and (\n      p_author_id = auth.uid()\n      or public.is_current_user_admin_or_moderator()\n      or exists (\n        select 1 from public.follow_relationships follow\n        join public.profiles author on author.id = follow.target_id\n        where follow.follower_id = auth.uid()\n          and follow.target_id = p_author_id\n          and follow.target_type in ('player', 'fan')\n          and follow.target_type = author.account_type\n      )\n    );\n$$;\nrevoke all on function private.hoopfeed_can_read_author(uuid) from public, anon;\ngrant execute on function private.hoopfeed_can_read_author(uuid) to authenticated;\n");
  await db.exec("alter table public.feed_posts enable row level security; create policy \"unified hoopfeed approved posts read\" on public.feed_posts for select to authenticated using (status='approved' and public.can_use_unified_hoopfeed() and private.hoopfeed_can_read_author(author_id));");
  const checksSetup = await readFile(new URL("../supabase/candidates/hoop_story_private_checks_review_only.sql", import.meta.url), "utf8");
  await db.exec(checksSetup);
  const setup = await readFile(new URL("../supabase/candidates/hoop_story_private_reactions_review_only.sql", import.meta.url), "utf8");
  await db.exec(setup);
  assert.doesNotMatch(checksSetup, /^\s*GRANT\s/im);
  assert.doesNotMatch(setup, /^\s*GRANT\s/im);
  for (const role of ["anon", "authenticated", "service_role"]) {
    assert.equal(await value("select has_function_privilege($1,'private.story_reaction_viewer(uuid,text,boolean)','execute')", role), false);
    assert.equal(await value("select has_function_privilege($1,'private.story_reaction_author_counts(uuid)','execute')", role), false);
    assert.equal(await value("select has_table_privilege($1,'private.story_reactions','select')", role), false);
  }
  await db.exec("grant usage on schema private,auth,hoopcheck_security to authenticated; grant select on public.feed_posts,public.feed_post_archives to authenticated; grant select,insert,delete on private.story_reactions to authenticated; grant execute on function private.story_check_post_ok(public.feed_posts),private.story_reaction_viewer(uuid,text,boolean),private.story_reaction_author_counts(uuid),private.post16_account_interaction_allowed(uuid) to authenticated;");
  for (const profile of [author, viewer, other, outsider]) {
    await db.query("insert into auth.users values($1)", [profile]); await db.query("insert into public.profiles values($1,'player')", [profile]);
  }
  for (const follower of [viewer, other]) await db.query("insert into follow_relationships values($1,$2,'player')", [follower, author]);
  for (const post of [photo, expired, held, reshared, wrongPhoto, video, community]) {
    const ref = "hoopfeed-private-images/" + (post === wrongPhoto ? viewer : author) + "/" + id(100) + ".jpg";
    await db.query("insert into feed_posts values($1,$2,'story',$3,$4, now()+$5::interval,$6,$7,$8,jsonb_build_array($8::text))", [post, author, post === held ? "held" : "approved", post === community, post === expired ? "-1 day" : "1 day", post === reshared ? photo : null, post === video ? "protected-video-ref" : null, ref]);
  }
  // A follower can react in every kind, idempotently, and read only own state.
  await signIn(viewer);
  assert.deepEqual(await react(), { reaction: "check", reacted: false });
  assert.deepEqual(await react(photo, "check", true), { reaction: "check", reacted: true });
  assert.deepEqual(await react(photo, "check", true), { reaction: "check", reacted: true });
  assert.deepEqual(await react(photo, "heart", true), { reaction: "heart", reacted: true });
  assert.deepEqual(await react(photo, "fire", true), { reaction: "fire", reacted: true });
  assert.deepEqual(await react(photo, "heart"), { reaction: "heart", reacted: true });
  await deny(() => react(photo, "wow", true));
  assert.equal(await value("select count(*)::int from private.story_reactions"), 3); // RLS scopes the table to own rows.
  for (const post of [expired, held, reshared, wrongPhoto, video, community, id(900)]) await deny(() => react(post, "check", true));
  // A second follower has independent state.
  await signIn(other);
  assert.deepEqual(await react(), { reaction: "check", reacted: false });
  assert.deepEqual(await react(photo, "check", true), { reaction: "check", reacted: true });
  assert.equal(await value("select count(*)::int from private.story_reactions"), 1);
  // The author cannot react to the own Story and sees aggregate counts only:
  // the exact payload shape carries kinds and numbers, never reactor identities.
  await signIn(author);
  await deny(() => react(photo, "check", true));
  assert.deepEqual(await counts(), { counts: { check: 2, fire: 1, heart: 1 } });
  await deny(() => counts(expired));
  // A non-follower can neither react, read state, nor read counts.
  await signIn(outsider);
  await deny(() => react());
  await deny(() => react(photo, "check", true));
  await deny(() => counts());
  // A block in either direction denies the interaction and excludes the
  // reactor from the author's aggregate.
  await owner(); await db.query("insert into user_blocks values($1,$2)", [author, viewer]);
  await signIn(viewer); await deny(() => react()); await deny(() => react(photo, "check", false));
  await signIn(author); assert.deepEqual(await counts(), { counts: { check: 1 } });
  await owner(); await db.exec("delete from user_blocks"); await db.query("insert into user_blocks values($1,$2)", [viewer, author]);
  await signIn(viewer); await deny(() => react(photo, "check", true));
  await signIn(author); assert.deepEqual(await counts(), { counts: { check: 1 } });
  // A viewer who archived the Story can no longer change state, and their
  // reactions drop out of the author's aggregate.
  await owner(); await db.exec("delete from user_blocks"); await db.query("insert into feed_post_archives values($1,$2)", [viewer, photo]);
  await signIn(viewer); await deny(() => react(photo, "check", false));
  await signIn(author); assert.deepEqual(await counts(), { counts: { check: 1 } });
  await owner(); await db.exec("delete from feed_post_archives");
  // Session, MFA and entitlement gates deny writes; state survives intact.
  await signIn(viewer);
  for (const setting of ["test.session", "test.mfa", "test.entitled"]) {
    await db.query("select set_config($1,'no',false)", [setting]); await deny(() => react(photo, "check", true)); await db.query("select set_config($1,'yes',false)", [setting]);
  }
  assert.deepEqual(await react(photo, "check", false), { reaction: "check", reacted: false });
  assert.deepEqual(await react(photo, "check", true), { reaction: "check", reacted: true });
  // Cascades: deleting a viewer removes their reactions; deleting the Story
  // removes every reaction on it.
  await owner(); await db.query("delete from auth.users where id=$1", [viewer]);
  assert.equal(await value("select count(*)::int from private.story_reactions"), 1);
  await db.query("delete from feed_posts where id=$1", [photo]);
  assert.equal(await value("select count(*)::int from private.story_reactions"), 0);
  console.log("PASS private Story reactions SQL: follower reacts per kind, non-follower/blocked/archived/expired denied, author aggregate counts only, denies and cascades");
} finally { await db.close(); }

// Client contract: flags off is fully inert; flags on reaches only the two
// private-schema RPCs with exact arguments and strict payload shapes.
const libSrc = await readFile(new URL("../lib/hoopfeed/private-story-reactions.ts", import.meta.url), "utf8");
const libCode = stripTypeScriptTypes(libSrc);
const loadLib = unique => import("data:text/javascript;charset=utf-8," + encodeURIComponent(libCode + "\n//" + unique));
const [cOwner, cAuthor, cStory, cThird] = [21, 22, 23, 24].map(id);
const cScope = { owner: cOwner, author: cAuthor, story: cStory, expiresAt: new Date(Date.now() + 120000).toISOString() };
const cAuthorScope = { owner: cAuthor, story: cStory, expiresAt: cScope.expiresAt };
const signal = new AbortController().signal;
function reactionFixture({ member = cOwner, identity = member, viewerData, viewerError = null, countsData = { counts: { check: 2, heart: 1 } }, countsError = null } = {}) {
  const calls = [];
  const own = { check: true, heart: false, fire: true };
  function builder(fn, args) {
    const b = {
      setHeader(...a) { calls.push(["header", ...a]); return b; },
      abortSignal(s) { assert.equal(s.aborted, false); calls.push(["signal", fn]); return b; },
      then(resolve, reject) {
        let out;
        if (fn === "story_reaction_viewer") out = viewerError ? { data: null, error: viewerError }
          : { data: viewerData ?? { reaction: args.p_reaction, reacted: args.p_set === null ? own[args.p_reaction] : args.p_set }, error: null };
        else if (fn === "story_reaction_author_counts") out = countsError ? { data: null, error: countsError } : { data: countsData, error: null };
        else out = { data: null, error: { code: "PGRST202" } };
        return Promise.resolve(out).then(resolve, reject);
      },
    };
    return b;
  }
  return {
    calls, client: {
      auth: {
        getSession: async () => ({ data: { session: { user: { id: member }, access_token: "test-signed" } }, error: null }),
        getUser: async token => { calls.push(["validate", token]); return { data: { user: { id: identity } }, error: null }; },
      },
      schema: name => { calls.push(["schema", name]); assert.equal(name, "private"); return { rpc: (fn, args) => { calls.push(["rpc", fn, args]); return builder(fn, args); } }; },
    },
  };
}
delete process.env.EXPO_PUBLIC_HOOPCHECK_STORY_PRIVATE_REACTIONS_ENABLED;
delete process.env.NEXT_PUBLIC_HOOPCHECK_STORY_PRIVATE_REACTIONS_ENABLED;
{
  const { privateStoryReactionsClient } = await loadLib("off"), f = reactionFixture();
  assert.equal(await privateStoryReactionsClient(f.client, "native").state(cScope, signal), null);
  assert.equal(await privateStoryReactionsClient(f.client, "web").authorCounts(cAuthorScope, signal), null);
  await assert.rejects(privateStoryReactionsClient(f.client, "native").set(cScope, "check", true, signal));
  assert.deepEqual(f.calls, []);
}
process.env.EXPO_PUBLIC_HOOPCHECK_STORY_PRIVATE_REACTIONS_ENABLED = "true";
process.env.NEXT_PUBLIC_HOOPCHECK_STORY_PRIVATE_REACTIONS_ENABLED = "true";
const { privateStoryReactionsClient } = await loadLib("on");
for (const platform of ["native", "web"]) {
  const f = reactionFixture(), client = privateStoryReactionsClient(f.client, platform);
  assert.deepEqual(await client.state(cScope, signal), { check: true, heart: false, fire: true });
  assert.deepEqual(f.calls.filter(c => c[0] === "rpc"), [
    ["rpc", "story_reaction_viewer", { p_post: cStory, p_reaction: "check", p_set: null }],
    ["rpc", "story_reaction_viewer", { p_post: cStory, p_reaction: "heart", p_set: null }],
    ["rpc", "story_reaction_viewer", { p_post: cStory, p_reaction: "fire", p_set: null }],
  ]);
  assert.ok(f.calls.filter(c => c[0] === "schema").every(c => c[1] === "private"));
  assert.equal(f.calls.filter(c => c[0] === "header" && c[1] === "Authorization" && c[2] === "Bearer test-signed").length, 3);
}
{
  const f = reactionFixture(), client = privateStoryReactionsClient(f.client, "native");
  assert.equal(await client.set(cScope, "heart", true, signal), true);
  assert.deepEqual(f.calls.filter(c => c[0] === "rpc"), [["rpc", "story_reaction_viewer", { p_post: cStory, p_reaction: "heart", p_set: true }]]);
}
for (const opts of [{ viewerData: { reaction: "heart", reacted: false } }, { viewerError: { code: "42501" } }]) {
  const f = reactionFixture(opts);
  await assert.rejects(privateStoryReactionsClient(f.client, "native").set(cScope, "heart", true, signal));
  assert.equal(f.calls.filter(c => c[0] === "rpc").length, 1);
}
{
  const f = reactionFixture({ identity: cThird });
  await assert.rejects(privateStoryReactionsClient(f.client, "native").state(cScope, signal));
  assert.ok(!f.calls.some(c => c[0] === "rpc"));
}
{
  const f = reactionFixture({ member: cAuthor }), client = privateStoryReactionsClient(f.client, "native");
  assert.deepEqual(await client.authorCounts(cAuthorScope, signal), { check: 2, heart: 1, fire: 0 });
  assert.deepEqual(f.calls.filter(c => c[0] === "rpc"), [["rpc", "story_reaction_author_counts", { p_post: cStory }]]);
}
// Any payload carrying more than aggregate counts (or a non-count value) is
// rejected whole: reactor identities must never reach the author client.
for (const bad of [{ counts: { check: 2 }, viewers: [cOwner] }, { counts: { check: -1 } }, { counts: { check: 1.5 } }, { counts: { wow: 3 } }, { counts: null }, {}]) {
  const f = reactionFixture({ member: cAuthor, countsData: bad });
  await assert.rejects(privateStoryReactionsClient(f.client, "native").authorCounts(cAuthorScope, signal));
}
for (const badScope of [{ ...cScope, expiresAt: new Date(0).toISOString() }, { ...cScope, author: cOwner }, { ...cScope, story: "not-a-uuid" }]) {
  const f = reactionFixture();
  await assert.rejects(privateStoryReactionsClient(f.client, "web").state(badScope, signal));
  assert.deepEqual(f.calls, []);
}
{
  const f = reactionFixture();
  await assert.rejects(privateStoryReactionsClient(f.client, "native").set(cScope, "wow", true, signal));
  assert.deepEqual(f.calls, []);
}
{
  const abort = new AbortController(); abort.abort();
  const f = reactionFixture();
  await assert.rejects(privateStoryReactionsClient(f.client, "native").state(cScope, abort.signal));
  assert.deepEqual(f.calls, []);
}
console.log("PASS private Story reactions client: disabled inert, signed exact private RPCs, strict aggregate-only counts, mismatched/expired/switched/aborted paths");
