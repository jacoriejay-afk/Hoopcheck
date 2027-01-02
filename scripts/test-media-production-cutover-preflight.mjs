import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
const read = path => readFile(new URL("../"+path,import.meta.url),"utf8");
const sql = await read("supabase/candidates/media_production_cutover_preflight_read_only.sql");
const candidates = await Promise.all([
 read("supabase/candidates/hoopreels_storage_delivery_review_only.sql"),
 read("supabase/candidates/story_production_provider_cycle_guard_review_only.sql")
]);
const hash = s => createHash("md5").update(s).digest("hex");
test("preflight pins the exact reviewed function bodies", () => {
 const bodies = new Map();
 for (const source of candidates) {
  const re=/CREATE(?: OR REPLACE)? FUNCTION\s+([\w.]+)\s*\([\s\S]*?\bAS\s+(\$[a-z_]*\$)([\s\S]*?)\2/gi;
  for (const m of source.matchAll(re)) bodies.set(m[1],hash(m[3]));
 }
 const pins=[...sql.matchAll(/\('([\w.]+)', '([a-f0-9]{32})', '([a-f0-9]{32})'\)/g)];
 assert.equal(pins.length,19);
 assert.equal(new Set(pins.map(p=>p[1])).size,19);
 for (const [,name,body] of pins) assert.equal(body,bodies.get(name),name);
});
test("report remains read-only and cannot authorize activation", () => {
 const code=sql.replace(/--[^\n]*/g,"");
 assert.doesNotMatch(code,/\b(INSERT|UPDATE|DELETE|ALTER|CREATE|DROP|GRANT|REVOKE|COMMIT|COPY|TRUNCATE|CALL|DO)\b/i);
 assert.equal((code.match(/;/g)||[]).length,1);
 assert.match(code,/'activation_authorized',false/);
 assert.match(code,/7690937582311211359/);
 assert.match(code,/story_production_credential_only_hold/);
 assert.match(code,/external_evidence_required/);
});
