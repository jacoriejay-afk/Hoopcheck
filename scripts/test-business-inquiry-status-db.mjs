// Disposable PostgreSQL only. Install @electric-sql/pglite@0.4.2 in scratch
// or supply its absolute module path via HOOPCHECK_DISPOSABLE_PGLITE_MODULE.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const { PGlite } = await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE ?? "@electric-sql/pglite");
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const owner = "00000000-0000-4000-8000-000000000001";
const admin = "00000000-0000-4000-8000-000000000002";
const player = "00000000-0000-4000-8000-000000000003";
const id = "00000000-0000-4000-8000-000000000004";

test("private business inbox owner authorization, status versioning, and non-destructive rollback", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon NOLOGIN;
      CREATE ROLE authenticated NOLOGIN;
      CREATE ROLE service_role NOLOGIN;
      CREATE SCHEMA auth;
      CREATE SCHEMA hoopcheck_security;
      CREATE SCHEMA hoopcheck_deletion_private;
      CREATE TABLE public.admin_roles(user_id uuid, role text);
      INSERT INTO public.admin_roles VALUES ('${owner}', 'admin'), ('${admin}', 'admin');
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
        $$ SELECT nullif(current_setting('fixture.uid', true), '')::uuid $$;
      CREATE FUNCTION hoopcheck_security.is_approved_owner() RETURNS boolean LANGUAGE sql AS
        $$ SELECT auth.uid() = '${owner}'::uuid OR auth.uid() = '${player}'::uuid $$;
      CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql AS
        $$ SELECT current_setting('fixture.mfa', true) = 'on' $$;
      CREATE FUNCTION hoopcheck_deletion_private.active_caller_session() RETURNS boolean LANGUAGE sql AS
        $$ SELECT current_setting('fixture.session', true) = 'on' $$;
    `);
    await db.exec(read("docs/sql/public-business-inquiries.sql"));
    await db.exec(read("docs/sql/business-inquiry-rate-limit.sql"));
    await db.exec(read("docs/sql/admin-business-inquiry-inbox.sql"));
    await db.exec(read("supabase/migrations/20261113153000_owner_directory_business_rpc.sql")
      .split("-- Confidential business inquiries must be owner-admin only.")[1]);
    await db.query("INSERT INTO public.public_business_inquiries(id,name,email,type,message) VALUES ($1,'First message','first@example.invalid','sponsor','Private fixture note')", [id]);
    await db.exec(read("supabase/migrations/20261217082000_business_inquiry_status_management.sql"));
    const readInbox = (status = null) => db.query("SELECT * FROM public.admin_list_public_business_inquiries_v2($1, 50)", [status]);
    const change = (version, status) => db.query("SELECT * FROM public.admin_set_public_business_inquiry_status($1,$2,$3)", [id,version,status]);
    const deny = (promise, code = "42501") => assert.rejects(promise, error => error.code === code);
    const session = async (user, mfa = "on", active = "on") => db.query(
      "SELECT set_config('fixture.uid',$1,false),set_config('fixture.mfa',$2,false),set_config('fixture.session',$3,false)", [user,mfa,active]);
    await db.exec("SET ROLE anon");
    await session(owner);
    await deny(readInbox());
    await deny(change(0, "closed"));
    await db.exec("RESET ROLE; SET ROLE authenticated;");
    await deny(db.query("SELECT * FROM public.public_business_inquiries"));
    await deny(db.query("UPDATE public.public_business_inquiries SET inbox_status='closed'"));
    for (const scope of [[admin], [player], [""], [owner, "off"], [owner, "on", "off"]]) {
      await session(...scope);
      await deny(readInbox());
      await deny(change(0, "closed"));
    }
    await session(owner);
    const before = (await readInbox()).rows;
    assert.equal(before[0].inbox_status, "new");
    assert.equal(before[0].inbox_version, 0);
    await deny(readInbox("invented"), "22023");
    await deny(change(0, "invented"), "22023");
    assert.deepEqual((await change(0, "new")).rows, []);
    assert.deepEqual((await change(0, "in_progress")).rows, [{ id, inbox_status:"in_progress", inbox_version:1 }]);
    assert.deepEqual((await change(0, "closed")).rows, []);
    assert.deepEqual((await readInbox("new")).rows, []);
    assert.equal((await readInbox("in_progress")).rows[0].message, "Private fixture note");
    assert.deepEqual((await change(1, "closed")).rows, [{ id, inbox_status:"closed", inbox_version:2 }]);
    assert.equal((await db.query("SELECT * FROM public.admin_list_public_business_inquiries(50)")).rows.length, 1);

    await db.exec("RESET ROLE; SET ROLE service_role;");
    assert.equal((await db.query("SELECT public.submit_business_inquiry('Another message','another@example.invalid','inquire','Delivery path still works') AS received")).rows[0].received, true);
    await deny(readInbox());
    await db.exec("RESET ROLE;");
    await db.exec(read("supabase/candidates/business_inquiry_status_management_rollback_review_only.sql"));
    const after = (await db.query("SELECT inbox_status, inbox_version, message FROM public.public_business_inquiries WHERE id=$1", [id])).rows[0];
    assert.deepEqual(after, { inbox_status:"closed", inbox_version:2, message:"Private fixture note" });
    await db.exec("SET ROLE authenticated;");
    await session(owner);
    assert.equal((await db.query("SELECT * FROM public.admin_list_public_business_inquiries(50)")).rows.length, 2);
  } finally {
    await db.close();
  }
});
