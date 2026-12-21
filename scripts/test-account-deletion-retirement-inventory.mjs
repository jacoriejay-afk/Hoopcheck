import test from "node:test";
import {readFile} from "node:fs/promises";
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const fixtureUrl=new URL("../supabase/tests/account_deletion_retirement_inventory_isolated.sql",import.meta.url);
test("account-deletion retirement inventory denies unreviewed dependency changes",async()=>{
 const db=new PGlite();
 try {
  const fixture=await readFile(fixtureUrl,"utf8");
  const include="\\ir ../candidates/account_deletion_retirement_inventory_review_only.sql";
  const source=await readFile(new URL(include.slice(4),fixtureUrl),"utf8");
  await db.exec(fixture.replace(include,source).replace(/^\\set .*\n/m,""));
 } finally { await db.close(); }
});
