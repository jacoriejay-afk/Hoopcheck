// Disposable only. Set HOOPCHECK_DISPOSABLE_PGLITE_MODULE to an installed
// @electric-sql/pglite module in scratch, or make it available locally.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const { PGlite } = await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE ?? "@electric-sql/pglite");
const source = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const id = suffix => "00000000-0000-4000-8000-0000000000" + suffix;
const owner = id("01"), another = id("02"), optedOut = id("03"), notFollowing = id("04");
const unrelated = id("05"), globallyOff = id("06"), coach = id("10"), otherCoach = id("11"), club = id("12");

test("coach Watchlist in-app updates require a meaningful public change and exact opted-in follower", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon NOLOGIN;
      CREATE ROLE authenticated NOLOGIN;
      CREATE ROLE service_role NOLOGIN;
      CREATE TABLE public.coaches(id uuid PRIMARY KEY, active boolean, name text, current_team_id uuid, source_id text);
      CREATE TABLE public.user_watchlists(user_id uuid NOT NULL,target_type text,target_id uuid,follow boolean,alert_updates boolean);
      CREATE TABLE public.user_preferences(user_id uuid PRIMARY KEY,notifications_enabled boolean);
      CREATE TABLE public.notifications(user_id uuid NOT NULL,target_type text CHECK(target_type IN ('team','league','coach')),
        target_id uuid, notification_type text CHECK(notification_type IN ('update','review','rating')), title text, body text);
      CREATE FUNCTION public.create_entity_update_notifications() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RETURN NEW; END; $$;
      INSERT INTO public.coaches VALUES ('${coach}',true,'Original name',NULL,'private-fixture-source'),
        ('${otherCoach}',true,'Other coach',NULL,NULL);
      INSERT INTO public.user_watchlists VALUES
        ('${owner}','coach','${coach}',true,true), ('${owner}','coach','${coach}',true,true),
        ('${another}','coach','${coach}',true,true),('${optedOut}','coach','${coach}',true,false),
        ('${notFollowing}','coach','${coach}',false,true),('${unrelated}','team','${coach}',true,true),
        ('${unrelated}','coach','${otherCoach}',true,true),('${globallyOff}','coach','${coach}',true,true);
      INSERT INTO public.user_preferences VALUES ('${owner}',true),('${optedOut}',true),
        ('${notFollowing}',true),('${unrelated}',true),('${globallyOff}',false);
    `);
    await db.exec(source("supabase/candidates/watchlist_coach_updates_review_only.sql"));
    const notices = () => db.query("SELECT * FROM public.notifications ORDER BY user_id");
    for (const role of ["anon", "authenticated", "service_role"]) {
      assert.equal((await db.query("SELECT has_function_privilege($1,'public.create_coach_watchlist_update_notifications()','EXECUTE') AS allowed", [role])).rows[0].allowed, false);
    }
    await db.query("UPDATE public.coaches SET source_id='new-private-source' WHERE id=$1", [coach]);
    await db.query("UPDATE public.coaches SET name=name WHERE id=$1", [coach]);
    await db.query("UPDATE public.coaches SET name='Inactive change',active=false WHERE id=$1", [coach]);
    await db.query("UPDATE public.coaches SET name='Not a public-to-public transition',active=true WHERE id=$1", [coach]);
    assert.equal((await notices()).rows.length, 0);
    await db.query("UPDATE public.coaches SET name='New public name',current_team_id=$1 WHERE id=$2", [club,coach]);
    assert.deepEqual((await notices()).rows,[{
      user_id:owner,target_type:"coach",target_id:coach,notification_type:"update",
      title:"Coach profile updated",body:"An active coach you follow has an updated directory profile.",
    }]);
    await db.exec(source("supabase/candidates/watchlist_coach_updates_rollback_review_only.sql"));
    await db.query("UPDATE public.coaches SET name='After rollback' WHERE id=$1", [coach]);
    assert.equal((await notices()).rows.length, 1);
    assert.equal((await db.query("SELECT to_regprocedure('public.create_entity_update_notifications()') IS NOT NULL AS present")).rows[0].present, true);
  } finally {
    await db.close();
  }
});
