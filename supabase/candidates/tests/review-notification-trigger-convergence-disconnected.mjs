// Review-only disconnected synthetic PostgreSQL fixture. No hosted connection.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
const {PGlite}=await import(process.env.REVIEW_NOTIFICATION_PGLITE||"@electric-sql/pglite");
const db=new PGlite(),q=(sql,args)=>db.query(sql,args);
const path=name=>new URL("../../migrations/"+name,import.meta.url);
const legacy=await readFile(path("20261005233000_phase5_follow_alerts_language_oceania.sql"),"utf8");
const later=await readFile(path("20261019140000_trust_journey_claims_live_hub.sql"),"utf8");
const restore=await readFile(path("20261225220000_restore_create_review_notifications_live_definition.sql"),"utf8");
const convergence=await readFile(path("20261226201758_reconcile_duplicate_review_notification_trigger.sql"),"utf8");
const functionDdl=s=>s.match(/create or replace function public\.create_review_notifications\(\)[\s\S]*?\$\$;/i)?.[0];
const triggerDdl=(s,name)=>s.match(new RegExp("drop trigger if exists "+name+" on public\\.reviews;[\\s\\S]*?execute function public\\.create_review_notifications\\(\\);","i"))?.[0];
const legacyName="reviews_create_notifications",alternateName="reviews_create_watch_notifications";
const legacyFn=functionDdl(legacy),laterFn=functionDdl(later),restoredFn=functionDdl(restore);
const legacyTrigger=triggerDdl(legacy,legacyName),alternateTrigger=triggerDdl(later,alternateName);
for(const part of [legacyFn,laterFn,restoredFn,legacyTrigger,alternateTrigger])assert.ok(part);
const body=s=>s.match(/as \$\$([\s\S]*?)\$\$;/i)[1];
const md5=s=>createHash("md5").update(s).digest("hex");
const testFn=restoredFn.replace(body(restoredFn),body(restoredFn).replace(/\n\n/g,"\n"));
// Exact read-only production/Test preimages and source-restored body proven
// independently; no textual normalization is used by the migration guard.
assert.equal(md5(body(legacyFn)),"a012d1631ea9b9858793cb263530f0bd");
assert.equal(md5(body(testFn)),"7d6abf7b31f282efb773b070707c5283");
assert.equal(md5(body(restoredFn)),"14416c3cedb276040dd523fd2385875f");
const team="00000000-0000-4000-8000-000000000001";
const shape=async()=>({
 fn:(await q("SELECT oid::text,md5(prosrc) AS body,proacl::text AS acl,proconfig,prosecdef,provolatile FROM pg_proc WHERE oid='public.create_review_notifications()'::regprocedure")).rows[0],
 triggers:(await q("SELECT oid::text,tgname,tgenabled,pg_get_triggerdef(oid,false) AS definition FROM pg_trigger WHERE tgfoid='public.create_review_notifications()'::regprocedure ORDER BY tgname")).rows,
});
const notices=async()=>(await q("SELECT user_id,notification_type,count(*)::int AS n FROM public.notifications GROUP BY user_id,notification_type ORDER BY user_id,notification_type")).rows;
const expected=n=>[{user_id:1,notification_type:"rating",n},{user_id:1,notification_type:"review",n},{user_id:2,notification_type:"review",n},{user_id:3,notification_type:"rating",n}];
const resetNotices=()=>db.exec("DELETE FROM public.notifications"); // disposable fixture only
const insertReview=async(status="approved")=>q("INSERT INTO public.reviews(team_id,status) VALUES($1,$2) RETURNING id",[team,status]);
const dropKnown=()=>db.exec("DROP TRIGGER IF EXISTS reviews_create_notifications ON public.reviews; DROP TRIGGER IF EXISTS reviews_create_watch_notifications ON public.reviews;");
const acl=()=>db.exec("REVOKE EXECUTE ON FUNCTION public.create_review_notifications() FROM PUBLIC,anon,authenticated; GRANT EXECUTE ON FUNCTION public.create_review_notifications() TO service_role;");
let passed=0;
const test=async(name,fn)=>{await fn();console.log("PASS "+name);passed++;};
try {
 await db.exec(`
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
  CREATE TABLE public.teams(id uuid PRIMARY KEY,name text); CREATE TABLE public.leagues(id uuid PRIMARY KEY,name text); CREATE TABLE public.coaches(id uuid PRIMARY KEY,name text);
  CREATE TABLE public.reviews(id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, author_id uuid,team_id uuid,league_id uuid,coach_id uuid,overall_rating numeric,body text,fixture8 text,fixture9 text,fixture10 text,fixture11 text,fixture12 text,status text);
  CREATE TABLE public.user_watchlists(user_id integer,target_type text,target_id uuid,follow boolean,alert_reviews boolean,alert_ratings boolean,muted boolean DEFAULT false);
  CREATE TABLE public.user_preferences(user_id integer PRIMARY KEY,notifications_enabled boolean);
  CREATE TABLE public.notifications(user_id integer,target_type text,target_id uuid,notification_type text,title text,body text);
  INSERT INTO public.teams VALUES('${team}','Synthetic Team');
  INSERT INTO public.user_preferences VALUES(1,true),(2,true),(3,true),(4,false),(5,true);
  INSERT INTO public.user_watchlists(user_id,target_type,target_id,follow,alert_reviews,alert_ratings)
  VALUES(1,'team','${team}',true,true,true),(2,'team','${team}',true,true,false),(3,'team','${team}',true,false,true),(4,'team','${team}',true,true,true),(5,'team','${team}',false,true,true);
 `);
 await test("actual tracked source chain reproduces doubled review/rating event; exact convergence restores one",async()=>{
  await db.exec(legacyFn);await db.exec(legacyTrigger);await acl();
  await db.exec(laterFn);await db.exec(alternateTrigger);
  await db.exec(restore);
  const before=await shape();
  assert.equal(before.fn.body,"14416c3cedb276040dd523fd2385875f");
  assert.deepEqual(before.triggers.map(t=>t.tgname),[legacyName,alternateName]);
  await insertReview();assert.deepEqual(await notices(),expected(2));
  await resetNotices();
  await db.exec(convergence);
  const after=await shape();
  assert.deepEqual(after.fn,before.fn);
  assert.deepEqual(after.triggers,[before.triggers[0]]);
  await insertReview();assert.deepEqual(await notices(),expected(1));
  const exact=(await q("SELECT DISTINCT title,body FROM public.notifications ORDER BY title")).rows;
  assert.deepEqual(exact,[
   {title:"New rating: Synthetic Team",body:"A new approved rating may change the community rating."},
   {title:"New review: Synthetic Team",body:"A new approved player review is available."}
  ]);
  await resetNotices();
  const pending=(await insertReview("pending")).rows[0].id;assert.deepEqual(await notices(),[]);
  await q("UPDATE public.reviews SET status='approved' WHERE id=$1",[pending]);assert.deepEqual(await notices(),expected(1));
  await resetNotices();await q("UPDATE public.reviews SET body='Updated text' WHERE id=$1",[pending]);assert.deepEqual(await notices(),[]);
  await db.exec(convergence);assert.deepEqual(await shape(),after);
 });
 await test("known live Production singleton is an exact no-op",async()=>{
  await dropKnown();await db.exec(legacyFn);await acl();await db.exec(legacyTrigger);
  const before=await shape();assert.equal(before.fn.body,"a012d1631ea9b9858793cb263530f0bd");
  await db.exec(convergence);assert.deepEqual(await shape(),before);
  await resetNotices();await insertReview();assert.deepEqual(await notices(),expected(1));
 });
 await test("known live Test singleton is an exact no-op",async()=>{
  await dropKnown();await db.exec(testFn);await acl();await db.exec(alternateTrigger);
  const before=await shape();assert.equal(before.fn.body,"7d6abf7b31f282efb773b070707c5283");
  await db.exec(convergence);assert.deepEqual(await shape(),before);
  await resetNotices();await insertReview();assert.deepEqual(await notices(),expected(1));
 });
 await test("unknown body, ACL, binding or trigger shape cannot be silently reconciled",async()=>{
  // Establish the sole legitimate source dual state, then mutate one dimension
  // inside a disposable transaction at a time. Failure must preserve baseline.
  await dropKnown();await db.exec(restore);await db.exec(legacyTrigger);await db.exec(alternateTrigger);
  const base=await shape();
  for(const drift of [
   "GRANT EXECUTE ON FUNCTION public.create_review_notifications() TO authenticated",
   "ALTER TABLE public.reviews DISABLE TRIGGER reviews_create_watch_notifications",
   "CREATE TRIGGER unexpected_review_notifications AFTER INSERT ON public.reviews FOR EACH ROW EXECUTE FUNCTION public.create_review_notifications()",
   "DROP TRIGGER reviews_create_watch_notifications ON public.reviews; CREATE TRIGGER reviews_create_watch_notifications AFTER INSERT OR UPDATE OF status ON public.reviews FOR EACH ROW WHEN (new.status='pending') EXECUTE FUNCTION public.create_review_notifications()",
   "DROP TRIGGER reviews_create_notifications ON public.reviews; DROP TRIGGER reviews_create_watch_notifications ON public.reviews",
   "DROP TRIGGER reviews_create_watch_notifications ON public.reviews; CREATE FUNCTION public.fixture_wrong_review_trigger() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END $$; CREATE TRIGGER reviews_create_watch_notifications AFTER INSERT OR UPDATE OF status ON public.reviews FOR EACH ROW WHEN (new.status='approved') EXECUTE FUNCTION public.fixture_wrong_review_trigger()",
   "CREATE OR REPLACE FUNCTION public.create_review_notifications() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$ BEGIN RETURN NEW; END $$",
   legacyFn // a different, reviewed live body is not the tracked dual origin
  ]){
   await db.exec("BEGIN;");await db.exec(drift);
   await assert.rejects(db.exec(convergence),/Review notification .* drift/,drift.slice(0,96));
   await db.exec("ROLLBACK;");
   assert.deepEqual(await shape(),base);
  }
 });
 console.log(passed+" review notification trigger convergence groups PASS");
} finally {await db.close();}
