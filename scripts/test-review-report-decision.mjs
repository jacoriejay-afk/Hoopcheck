import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const reportId = "00000000-0000-4000-8000-000000000111";
const actor = "00000000-0000-4000-8000-000000000222";
const source = readFileSync(new URL("../app/api/admin/review-reports/[reportId]/route.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function harness(initial, { concurrent = false, authorized = true } = {}) {
  let status = initial, reads = 0, release;
  const awaiting = new Promise(res => { release = res; });
  const audits = [], attempts = [];
  const db = { from(table) {
    if (table === "review_moderation_events") return { insert: async event => { audits.push(event); return { error: null }; } };
    assert.equal(table, "review_reports");
    let next, requested, observed;
    const query = {
      select() { return query; },
      update(values) { next = values.status; return query; },
      eq(key, value) { if (key === "id") requested = value; else if (key === "status") observed = value; else assert.fail(key); return query; },
      async maybeSingle() {
        assert.equal(requested, reportId);
        if (next === undefined) {
          const snapshot = status;
          if (concurrent && ++reads <= 2) { if (reads === 2) release(); await awaiting; }
          return { data: snapshot === null ? null : { id: reportId, status: snapshot }, error: null };
        }
        attempts.push({ observed, next });
        if (status === null || observed !== undefined && observed !== status) return { data: null, error: null };
        status = next;
        return { data: { id: reportId }, error: null };
      },
    };
    return query;
  } };
  const mod = { exports: {} };
  new Function("require", "module", "exports", compiled)((name) => {
    if (name === "next/server") return { NextResponse: { json: (body, init) => Response.json(body, init) } };
    if (name.endsWith("/review-moderation")) return { authorizeModeratorRequest: async () => authorized
      ? { ok: true, supabase: db, user: { id: actor } }
      : { ok: false, response: Response.json({}, { status: 403 }) } };
    throw Error(name);
  }, mod, mod.exports);
  return {
    decide: (value) => mod.exports.PATCH(new Request("https://moderation.invalid", { method: "PATCH", body: JSON.stringify({ status: value }) }), { params: Promise.resolve({ reportId }) }),
    current: () => status, audits, attempts,
  };
}

test("a stale moderator cannot overwrite a closed report", async () => {
  const h = harness("resolved");
  const response = await h.decide("dismissed");
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, "report_conflict");
  assert.equal(h.current(), "resolved");
  assert.deepEqual(h.attempts, []);
  assert.deepEqual(h.audits, []);
});

test("two moderators who saw open cannot both decide or create conflicting audits", async () => {
  const h = harness("open", { concurrent: true });
  const responses = await Promise.all([h.decide("resolved"), h.decide("dismissed")]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 409]);
  assert.equal(h.attempts.length, 2);
  assert.ok(h.attempts.every(attempt => attempt.observed === "open"));
  assert.deepEqual(h.audits, [{ report_id: reportId, actor_id: actor, entity_type: "report", from_status: "open", to_status: h.current() }]);
});

test("unknown and unauthorized decisions do not mutate or write an audit", async () => {
  const missing = harness(null);
  const blocked = harness("open", { authorized: false });
  assert.equal((await missing.decide("resolved")).status, 404);
  assert.equal((await blocked.decide("resolved")).status, 403);
  for (const h of [missing, blocked]) assert.deepEqual([h.attempts, h.audits], [[], []]);
});
