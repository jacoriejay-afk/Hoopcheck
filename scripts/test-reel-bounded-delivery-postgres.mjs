import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { spawnSync } from "node:child_process";

assert.equal(process.env.CI, "true", "isolated CI fixture only");
assert.equal(process.env.GITHUB_ACTIONS, "true", "isolated CI fixture only");
const name = "hc_reel_bound_" + randomBytes(8).toString("hex");
function psql(database, sql) {
  const r = spawnSync("psql", ["-X", "-qAt", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-p", "5432", "-U", "postgres", "-d", database],
    { input: sql, encoding: "utf8", env: { ...process.env, PGOPTIONS: "-c search_path=pg_catalog,public" } });
  if (r.error) throw r.error;
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
}
assert.equal(psql("postgres", "SELECT current_database();"), "postgres");
const createdRoles = [];
let created = false;
try {
  for (const role of ["anon", "authenticated", "service_role"]) {
    if (psql("postgres", `SELECT count(*) FROM pg_roles WHERE rolname='${role}';`) === "0") {
      psql("postgres", `CREATE ROLE ${role} NOLOGIN;`);
      createdRoles.push(role);
    }
  }
  psql("postgres", `CREATE DATABASE ${name};`); created = true;
  psql(name, `
    CREATE SCHEMA auth;
    CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$
      SELECT nullif(current_setting('request.jwt.claims',true),'')::jsonb
    $$;
    CREATE SCHEMA hoopcheck_reel_submission_private;
    CREATE TABLE hoopcheck_reel_submission_private.config(
      singleton boolean PRIMARY KEY, enabled boolean, publication_enabled boolean, worker_enabled boolean,
      storage_delivery_enabled boolean, storage_cleanup_qualified boolean,
      storage_allowance_evidence text, storage_allowance_until timestamptz
    );
    CREATE TABLE hoopcheck_reel_submission_private.storage_work(
      post_id uuid PRIMARY KEY, fence uuid, owner_id uuid, state text,
      video_bytes bigint, thumbnail_bytes bigint, video_sha256 text, thumbnail_sha256 text,
      video_version text, thumbnail_version text, source_ok boolean, outputs_ok boolean
    );
    CREATE FUNCTION hoopcheck_reel_submission_private.storage_source_current(uuid) RETURNS boolean
      LANGUAGE sql STABLE AS $$ SELECT source_ok FROM hoopcheck_reel_submission_private.storage_work WHERE post_id=$1 $$;
    CREATE FUNCTION hoopcheck_reel_submission_private.storage_outputs_current(uuid) RETURNS boolean
      LANGUAGE sql STABLE AS $$ SELECT outputs_ok FROM hoopcheck_reel_submission_private.storage_work WHERE post_id=$1 $$;
    INSERT INTO hoopcheck_reel_submission_private.config VALUES
      (true,true,true,false,true,true,repeat('a',64),clock_timestamp()+interval '1 hour');
    INSERT INTO hoopcheck_reel_submission_private.storage_work VALUES
      ('11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222',
       '44444444-4444-4444-4444-444444444444','approved',6,4,repeat('a',64),repeat('b',64),'v1','v2',true,true);
  `);
  const sql = await readFile(new URL("../supabase/candidates/reel_bounded_delivery_reservation_review_only.sql", import.meta.url), "utf8");
  assert.match(sql, /ROLLBACK;\s*$/);
  // Replace only the final rollback inside this disposable database so assertions
  // run against the exact candidate in its own transaction.
  const checks = `
    DO $test$
    DECLARE p uuid:='11111111-1111-1111-1111-111111111111';
      f uuid:='22222222-2222-2222-2222-222222222222';
      v uuid:='33333333-3333-3333-3333-333333333333'; result jsonb;
    BEGIN
      IF has_function_privilege('anon','public.reserve_bounded_reel_delivery(uuid,uuid,uuid,text)','EXECUTE')
      OR has_function_privilege('authenticated','public.reserve_bounded_reel_delivery(uuid,uuid,uuid,text)','EXECUTE')
      OR NOT has_function_privilege('service_role','public.reserve_bounded_reel_delivery(uuid,uuid,uuid,text)','EXECUTE')
      OR has_table_privilege('service_role','hoopcheck_reel_submission_private.bounded_delivery_config','UPDATE')
      THEN RAISE EXCEPTION 'Privilege boundary failed'; END IF;
      PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
      IF public.reserve_bounded_reel_delivery(p,f,v,'video') IS NOT NULL THEN RAISE EXCEPTION 'Dark gate failed'; END IF;
      UPDATE hoopcheck_reel_submission_private.bounded_delivery_config SET enabled=true,
        evidence_sha256=repeat('a',64),expires_at=clock_timestamp()+interval '30 minutes',byte_budget=20;
      PERFORM set_config('request.jwt.claims','{"role":"authenticated"}',true);
      IF public.reserve_bounded_reel_delivery(p,f,v,'video') IS NOT NULL THEN RAISE EXCEPTION 'Role gate failed'; END IF;
      PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
      IF public.reserve_bounded_reel_delivery(p,f,v,'invalid') IS NOT NULL THEN RAISE EXCEPTION 'Kind gate failed'; END IF;
      UPDATE hoopcheck_reel_submission_private.storage_work SET outputs_ok=false;
      IF public.reserve_bounded_reel_delivery(p,f,v,'video') IS NOT NULL THEN RAISE EXCEPTION 'Output gate failed'; END IF;
      UPDATE hoopcheck_reel_submission_private.storage_work SET outputs_ok=true;
      result:=public.reserve_bounded_reel_delivery(p,f,v,'video');
      IF result->>'bytes' IS DISTINCT FROM '6' OR result->>'version' IS DISTINCT FROM 'v1' THEN RAISE EXCEPTION 'Video receipt failed'; END IF;
      result:=public.reserve_bounded_reel_delivery(p,f,v,'poster');
      IF result->>'bytes' IS DISTINCT FROM '4' OR result->>'version' IS DISTINCT FROM 'v2' THEN RAISE EXCEPTION 'Poster receipt failed'; END IF;
      IF public.reserve_bounded_reel_delivery(p,f,v,'video') IS NOT NULL THEN RAISE EXCEPTION 'Budget gate failed'; END IF;
      IF (SELECT bytes_reserved FROM hoopcheck_reel_submission_private.bounded_delivery_config)<>20
      OR (SELECT count(*) FROM hoopcheck_reel_submission_private.bounded_delivery_receipts)<>2
      THEN RAISE EXCEPTION 'Accounting failed'; END IF;
    END $test$;
    ROLLBACK;
  `;
  psql(name, sql.replace(/ROLLBACK;\s*$/, checks));
  assert.equal(psql(name, "SELECT to_regclass('hoopcheck_reel_submission_private.bounded_delivery_config') IS NULL;"), "t");
  console.log("Bounded Reel SQL fixture passed and rolled back");
} finally {
  if (created) psql("postgres", `DROP DATABASE ${name};`);
  for (const role of createdRoles.reverse()) psql("postgres", `DROP ROLE ${role};`);
}
