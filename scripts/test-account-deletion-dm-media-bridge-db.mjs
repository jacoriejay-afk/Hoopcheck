import test from "node:test";
import {readFile} from "node:fs/promises";
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const fixtureUrl=new URL("../supabase/tests/appstore_deletion_dm_media_cleanup_bridge_isolated.sql",import.meta.url);
test("account-deletion DM media cleanup bridge holds completion until the exact media receipt confirms",async()=>{
 const db=new PGlite();
 try {
  let fixture=await readFile(fixtureUrl,"utf8");
  // Inline every \ir include (worker-state candidate, then the bridge
  // migration) exactly as psql would read them, in order.
  for(const include of [...fixture.matchAll(/^\\ir (.+)$/gm)].map(m=>m[1])){
   const source=await readFile(new URL(include,fixtureUrl),"utf8");
   // A replacer function is required: the SQL sources contain $$ and $f$
   // sequences that String.replace would otherwise interpret as patterns.
   fixture=fixture.replace(`\\ir ${include}`,()=>source);
  }
  await db.exec(fixture.replace(/^\\set .*$/m,""));
 } finally { await db.close(); }
});
