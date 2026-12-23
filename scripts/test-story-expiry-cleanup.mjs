import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const { PGlite } = await import(process.env.STORY_EXPIRY_PGLITE || "@electric-sql/pglite");
const db = new PGlite();
const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12, "0");
const [ownerA, ownerB, ownerC, jobV1, jobV2, jobV3, postV1, photo1, photo2, photo3, livePost,
  fenceOld, fenceNew, srcObj, oldVideo, newVideo, newThumb, photoObj] =
  Array.from({ length: 18 }, (_, i) => id(i + 1));
const value = async (q, ...a) => Object.values((await db.query(q, a)).rows[0])[0];
const claim = () => value("select public.expired_story_media_cleanup_claim()");
const check = (u, f) => value("select public.expired_story_media_cleanup_check($1,$2)", u, f);
const issue = (u, f) => value("select public.expired_story_media_cleanup_issue($1,$2)", u, f);
const settle = (u, f, r) => value("select public.expired_story_media_cleanup_settle($1,$2,$3)", u, f, JSON.stringify(r));
const receipt = u => ({ receipt: "media_verified", unit_key: u, verified_absent: [] });
const asService = () => db.query("select set_config('request.jwt.claims','{\"role\":\"service_role\"}',false)");
const journal = async u => (await db.query("select state,fence,objects,receipt from hoopcheck_story_expiry_cleanup.objects where unit_key=$1", [u])).rows[0];
try {
  await db.exec("create role anon;create role authenticated;create role service_role; create schema auth;create schema storage;create schema hoopcheck_story_inspection;");
  await db.exec(`create table auth.users(id uuid primary key);
create table storage.buckets(id text primary key,public boolean,versioning_status text);
create table storage.objects(id uuid primary key,bucket_id text,name text,version text,archived_at timestamptz,is_delete_marker boolean,is_versioned boolean);
create table public.feed_posts(id uuid primary key,author_id uuid,post_kind text,status text,community_visible boolean,shared_post_id uuid,video_url text,image_url text,image_urls jsonb,expires_at timestamptz,created_at timestamptz);
create table public.fan_feed_posts(id uuid primary key,image_url text,video_url text);
create table public.team_fanfeed_posts(id uuid primary key,image_url text);
create table public.account_deletion_requests(user_id uuid,status text);
create table public.hoop_story_video_jobs(id uuid primary key,owner_id uuid not null,object_path text not null,content_type text,size_bytes bigint,declared_duration_ms integer,state text,created_at timestamptz,uploaded_at timestamptz,inspection_state text,inspected_object uuid,inspected_version text,inspected_sha256 text);
create table hoopcheck_story_inspection.transcodes(job_id uuid primary key,fence uuid,state text);
create table hoopcheck_story_inspection.publications(job_id uuid primary key,post_id uuid,owner_id uuid,fence uuid,video_sha256 text,thumbnail_sha256 text,created_at timestamptz,expires_at timestamptz);`);
  await db.query("insert into storage.buckets values('hoopfeed-private-videos',false,'DISABLED'),('hoopfeed-private-images',false,'DISABLED')");
  for (const u of [ownerA, ownerB, ownerC]) await db.query("insert into auth.users values($1)", [u]);

  const candidate = await readFile(new URL("../supabase/candidates/hoop_story_expired_media_cleanup_review_only.sql", import.meta.url), "utf8");
  const migration = await readFile(new URL("../supabase/migrations/20261223120200_hoop_story_expired_media_cleanup.sql", import.meta.url), "utf8");
  const body = s => s.slice(s.indexOf("BEGIN;"));
  assert.equal(body(migration), body(candidate), "migration body must be the candidate verbatim");
  await db.exec(candidate);

  // Ships disabled, and only the service role may call the contract.
  await asService();
  assert.deepEqual(await claim(), { state: "disabled" });
  for (const role of ["anon", "authenticated"]) {
    assert.equal(await value("select has_function_privilege($1,'public.expired_story_media_cleanup_claim()','execute')", role), false);
    assert.equal(await value("select has_function_privilege($1,'public.expired_story_media_cleanup_settle(text,uuid,jsonb)','execute')", role), false);
    assert.equal(await value("select has_table_privilege($1,'hoopcheck_story_expiry_cleanup.objects','select')", role), false);
  }
  assert.equal(await value("select has_function_privilege('service_role','public.expired_story_media_cleanup_claim()','execute')"), true);
  await db.query("select set_config('request.jwt.claims','{\"role\":\"authenticated\"}',false)");
  await assert.rejects(() => claim(), { code: "42501" });
  await asService();
  await db.exec("update hoopcheck_story_expiry_cleanup.config set worker_enabled=true where singleton");
  assert.deepEqual(await claim(), { state: "idle" });

  // Seed: V1 expired past grace with source + current-fence + superseded-fence
  // objects; V2 inside grace; V3 owned by an erasure-active owner.
  const srcPath = `story-quarantine/${ownerA}/${jobV1}.mp4`;
  const oldPath = `story-processed/${ownerA}/${jobV1}/${fenceOld}/video.mp4`;
  const newVideoPath = `story-processed/${ownerA}/${jobV1}/${fenceNew}/video.mp4`;
  const newThumbPath = `story-processed/${ownerA}/${jobV1}/${fenceNew}/thumbnail.jpg`;
  await db.query("insert into public.hoop_story_video_jobs values($1,$2,$3,'video/mp4',100,5000,'awaiting_moderation',now()-interval '28 hours',now()-interval '28 hours','verified',$4,'v1',$5)",
    [jobV1, ownerA, srcPath, srcObj, "a".repeat(64)]);
  await db.query("insert into hoopcheck_story_inspection.publications values($1,$2,$3,$4,$5,$6,now()-interval '28 hours',now()-interval '4 hours')",
    [jobV1, postV1, ownerA, fenceNew, "a".repeat(64), "b".repeat(64)]);
  await db.query("insert into public.feed_posts values($1,$2,'story','approved',false,null,$3,null,'[]'::jsonb,now()-interval '4 hours',now()-interval '28 hours')",
    [postV1, ownerA, "hoopfeed-private-videos/" + newVideoPath]);
  for (const [oid, name] of [[srcObj, srcPath], [oldVideo, oldPath], [newVideo, newVideoPath], [newThumb, newThumbPath]])
    await db.query("insert into storage.objects values($1,'hoopfeed-private-videos',$2,'v1',null,false,false)", [oid, name]);
  await db.query("insert into public.hoop_story_video_jobs values($1,$2,$3,'video/mp4',100,5000,'awaiting_moderation',now()-interval '25 hours',now()-interval '25 hours','verified',$4,'v1',$5)",
    [jobV2, ownerA, `story-quarantine/${ownerA}/${jobV2}.mp4`, id(90), "a".repeat(64)]);
  await db.query("insert into hoopcheck_story_inspection.publications values($1,null,$2,$3,$4,$5,now()-interval '25 hours',now()-interval '1 hour')",
    [jobV2, ownerA, fenceNew, "a".repeat(64), "b".repeat(64)]);
  await db.query("insert into public.hoop_story_video_jobs values($1,$2,$3,'video/mp4',100,5000,'awaiting_moderation',now()-interval '30 hours',now()-interval '30 hours','verified',$4,'v1',$5)",
    [jobV3, ownerB, `story-quarantine/${ownerB}/${jobV3}.mp4`, id(91), "a".repeat(64)]);
  await db.query("insert into hoopcheck_story_inspection.publications values($1,null,$2,$3,$4,$5,now()-interval '30 hours',now()-interval '6 hours')",
    [jobV3, ownerB, fenceNew, "a".repeat(64), "b".repeat(64)]);
  await db.query("insert into public.account_deletion_requests values($1,'processing')", [ownerB]);

  // V1 claims with the exact four-object set (source + superseded fence +
  // current fence pair), pinned ids and versions.
  const c1 = await claim();
  assert.equal(c1.unitKey, "video:" + jobV1);
  assert.equal(c1.kind, "video");
  assert.equal(c1.state, "claimed");
  assert.deepEqual(c1.objects.map(o => o.path), [oldPath, newThumbPath, newVideoPath, srcPath]); // name order
  assert.deepEqual(c1.objects.map(o => o.object_id), [oldVideo, newThumb, newVideo, srcObj]);
  // Nothing else is eligible yet: V2 is inside grace, V3 is erasure-owned.
  assert.deepEqual(await claim(), { state: "idle" });
  // Settle before deletion is refused: the catalog still holds the objects.
  assert.deepEqual(await check(c1.unitKey, c1.fence), { ok: true, catalogState: "present" });
  assert.equal(await settle(c1.unitKey, c1.fence, receipt(c1.unitKey)), false);
  assert.equal(await issue(c1.unitKey, id(99)), false); // wrong fence
  assert.equal(await issue(c1.unitKey, c1.fence), true);
  assert.equal(await issue(c1.unitKey, c1.fence), false); // already issued
  // Worker deletes exactly the claimed paths; absence settles with a receipt.
  await db.query("delete from storage.objects where name = any($1)", [c1.objects.map(o => o.path)]);
  assert.deepEqual(await check(c1.unitKey, c1.fence), { ok: true, catalogState: "absent" });
  assert.equal(await settle(c1.unitKey, c1.fence, receipt(c1.unitKey)), true);
  assert.equal(await settle(c1.unitKey, c1.fence, receipt(c1.unitKey)), false); // one-shot
  const j1 = await journal(c1.unitKey);
  assert.equal(j1.state, "confirmed");
  assert.equal(j1.receipt.receipt, "media_verified");

  // Photo units: P1 clean; P2 referenced by a live post (held, never
  // deleted); P3's object already absent (settles with an empty set).
  const photoRef = o => `hoopfeed-private-images/${o}/${id(100)}.jpg`;
  await db.query("insert into public.feed_posts values($1,$2,'story','approved',false,null,null,$3,jsonb_build_array($3::text),now()-interval '5 hours',now()-interval '29 hours')",
    [photo1, ownerA, photoRef(ownerA)]);
  await db.query("insert into storage.objects values($1,'hoopfeed-private-images',$2,'v9',null,false,false)",
    [photoObj, `${ownerA}/${id(100)}.jpg`]);
  const photo2Obj = id(102), photo2Ref = `hoopfeed-private-images/${ownerA}/${id(103)}.jpg`;
  await db.query("insert into public.feed_posts values($1,$2,'story','approved',true,null,null,$3,jsonb_build_array($3::text),now()-interval '5 hours',now()-interval '29 hours')",
    [photo2, ownerA, photo2Ref]);
  await db.query("insert into storage.objects values($1,'hoopfeed-private-images',$2,'v3',null,false,false)",
    [photo2Obj, `${ownerA}/${id(103)}.jpg`]);
  await db.query("insert into public.feed_posts values($1,$2,'discussion','approved',false,null,null,$3,jsonb_build_array($3::text),null,now()-interval '2 days')",
    [livePost, ownerC, photo2Ref]);
  await db.query("insert into public.feed_posts values($1,$2,'story','approved',false,null,null,$3,jsonb_build_array($3::text),now()-interval '5 hours',now()-interval '29 hours')",
    [photo3, ownerC, photoRef(ownerC).replace(id(100), id(101))]);

  const c2 = await claim();
  assert.equal(c2.unitKey, "photo:" + photo1);
  assert.deepEqual(c2.objects, [{ path: `${ownerA}/${id(100)}.jpg`, object_id: photoObj, version: "v9" }]);
  // Lease expiry re-presents the same unit under a fresh fence.
  await db.exec("update hoopcheck_story_expiry_cleanup.objects set lease_until=now()-interval '1 minute' where unit_key='" + c2.unitKey + "'");
  const c2b = await claim();
  assert.equal(c2b.unitKey, c2.unitKey);
  assert.notEqual(c2b.fence, c2.fence);
  assert.equal(await issue(c2.unitKey, c2.fence), false); // stale fence is dead
  assert.equal(await issue(c2b.unitKey, c2b.fence), true);
  await db.query("delete from storage.objects where id=$1", [photoObj]);
  assert.equal(await settle(c2b.unitKey, c2b.fence, receipt(c2.unitKey)), true);

  // P2 is journaled but held by the live reference; its object survives.
  const c3 = await claim();
  assert.equal(c3.unitKey, "photo:" + photo3);
  assert.deepEqual(c3.objects, []);
  assert.equal(await settle(c3.unitKey, c3.fence, receipt(c3.unitKey)), true); // already absent
  assert.deepEqual(await claim(), { state: "idle" });
  const j2 = await journal("photo:" + photo2);
  assert.equal(j2.state, "held");
  assert.equal(j2.fence, null);
  assert.equal(await value("select count(*)::int from storage.objects where id=$1", photo2Obj), 1);

  // Drift fails closed: a version change under a claimed photo unit makes
  // the catalog unknown and blocks issue and settle.
  const photo4 = id(120), photoObj4 = id(121);
  await db.query("insert into public.feed_posts values($1,$2,'story','approved',false,null,null,$3,jsonb_build_array($3::text),now()-interval '5 hours',now()-interval '29 hours')",
    [photo4, ownerC, `hoopfeed-private-images/${ownerC}/${id(121)}.jpg`]);
  await db.query("insert into storage.objects values($1,'hoopfeed-private-images',$2,'v1',null,false,false)",
    [photoObj4, `${ownerC}/${id(121)}.jpg`]);
  const c4 = await claim();
  assert.equal(c4.unitKey, "photo:" + photo4);
  await db.query("update storage.objects set version='v2' where id=$1", [photoObj4]);
  assert.deepEqual(await check(c4.unitKey, c4.fence), { ok: true, catalogState: "unknown" });
  assert.equal(await issue(c4.unitKey, c4.fence), false);
  assert.equal(await settle(c4.unitKey, c4.fence, receipt(c4.unitKey)), false);

  console.log("story-expiry-cleanup rehearsal: PASS");
} finally {
  await db.close();
}
