import "./test-media-production-cutover-preflight.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {composeExtendedCatalog} from "../supabase/candidates/tests/fixtures/reel_free_coordinator/compose_extended_catalog.mjs";
const read=p=>readFile(new URL("../"+p,import.meta.url),"utf8");
test("exact Reel base and dependency fragment compose once; mutation or COMMIT refused",async()=>{
 const root="supabase/candidates/tests/fixtures/reel_free_coordinator/";
 const [base,guard,proof]=await Promise.all([read(root+"coordinator.sql"),read(root+"extended_catalog_guard.sql"),read(root+"extended_catalog_guard_read_only.sql")]);
 const result=composeExtendedCatalog(base,guard);
 assert.match(result,/ROLLBACK;\s*$/);
 assert.equal((result.match(/CREATE FUNCTION hoopcheck_mux_free_private\.extended_catalog_ok\(\)/g)||[]).length,1);
 assert.match(result,/SELECT\s+hoopcheck_mux_free_private\.extended_catalog_ok\(\) AND/);
 assert.match(guard,/count\(\*\)=28 AND count\(\*\) FILTER \(WHERE expected=observed\)=28/);
 assert.match(guard,/FROM PUBLIC,anon,authenticated,service_role/);
 const pins=guard.slice(guard.indexOf("WITH wanted_relations"),guard.indexOf("SELECT count(*)=28")).trim();
 assert.ok(proof.includes(pins));
 for(const altered of [base+" ",base.replace(/ROLLBACK;\s*$/,"COMMIT;")])assert.throws(()=>composeExtendedCatalog(altered,guard));
 assert.throws(()=>composeExtendedCatalog(base,guard+" "));
});
test("Story predicate proof exercises exact helper expressions; hard hold and non-renewing ledger remain",async()=>{
 const [source,proof]=await Promise.all([read("supabase/candidates/story_production_provider_cycle_guard_review_only.sql"),read("supabase/candidates/tests/story_provider_cycle_predicates_read_only.sql")]);
 assert.match(source,/ROLLBACK;\s*$/);
 assert.doesNotMatch(source,/\bDROP\s+CONSTRAINT\b|\bSET\s+enabled\s*=\s*true\b/i);
 assert.match(source,/story_production_credential_only_hold/);
 assert.match(source,/SELECT coalesce\(sum\(reserved_egress_bytes\),0\) INTO used FROM hoopcheck_story_inspection\.technical_budget_months/);
 assert.match(source,/technical_budget_config WHERE singleton FOR UPDATE/);
 for(const marker of ["window","capacity"]){
  const expression=source.split("$"+marker+"$")[1].trim().replace(/^SELECT\s+/,"");
  assert.ok(proof.includes(expression),marker);
 }
 assert.match(source,/ON CONFLICT\(month\) DO UPDATE SET reserved_egress_bytes=ledger\.reserved_egress_bytes\+EXCLUDED\.reserved_egress_bytes/);
});
