import {readFileSync} from "node:fs";
import {test} from "node:test";
import assert from "node:assert/strict";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("legacy contact consent, scoped request notices, deletion and default-disabled behavior",async()=>{
 const {PGlite}=await import(process.env.CONTACT_REQUEST_PGLITE);
 const db=new PGlite();
 try{
  await db.exec("CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;");
  await db.exec(read("./contact-request-alert.fixture.sql"));
  await db.exec(read("../hoopcheck_contact_request_alert_review_only.sql"));
  await db.exec(read("./contact-request-alert.assertions.sql"));
  assert.equal((await db.query("SELECT count(*)::int AS n FROM public.notifications WHERE target_type='contact_request'")).rows[0].n,0);
 }finally{await db.close();}
});
