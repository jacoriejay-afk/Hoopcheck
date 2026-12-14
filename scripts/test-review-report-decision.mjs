import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const reportId = "00000000-0000-4000-8000-000000000111";
const actor = "00000000-0000-4000-8000-000000000222";
const source = readFileSync(new URL("../app/api/admin/review-reports/[reportId]/route.ts", import.meta.url), "utf8");
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
function harness({ results = [], authorized = true } = {}) {
  const calls = [];
  const service = { rpc: async (name, args) => { calls.push([name, args]); return results.shift(); } };
  const mod = { exports: {} };
  new Function("require", "module", "exports", compiled)((name) => {
    if (name === "next/server") return { NextResponse: { json: (body, init) => Response.json(body, init) } };
    if (name.endsWith("/review-moderation")) return { authorizeModeratorRequest: async () => authorized
      ? { ok: true, supabase: service, user: { id: actor } }
      : { ok: false, response: Response.json({}, { status: 403 }) } };
    throw Error(name);
  }, mod, mod.exports);
  return {
    decide: (status, other = {}) => mod.exports.PATCH(
      new Request("https://moderation.invalid", { method: "PATCH", body: JSON.stringify({ status, ...other }) }),
      { params: Promise.resolve({ reportId }) }
    ),
    calls,
  };
}
test("the verified actor and exact report enter only one service RPC per decision", async () => {
  const h = harness({ results: [{ data: "decided" }] });
  const response = await h.decide("resolved", { p_actor_id: "spoofed actor", p_report_id: "spoofed report" });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { success: true });
  assert.deepEqual(h.calls, [["decide_review_report_with_audit", { p_report_id: reportId, p_actor_id: actor, p_status: "resolved" }]]);
});
test("conflict and missing report outcomes do not become successful decisions", async () => {
  const h = harness({ results: [{ data: "conflict" }, { data: "missing" }] });
  const response = await h.decide("dismissed");
  assert.equal(response.status, 409);
  assert.equal((await response.json()).code, "report_conflict");
  assert.equal((await h.decide("resolved")).status, 404);
});
test("missing RPC, rejected audit, and unknown response fail closed", async () => {
  const h = harness({ results: [
    { error: { code: "PGRST202" } }, { error: { code: "42883" } },
    { error: { code: "23514" } }, { data: null },
  ] });
  for (const expected of [503,503,500,500]) {
    const response = await h.decide("resolved");
    assert.equal(response.status, expected);
    assert.notEqual((await response.json()).success, true);
  }
  assert.equal(h.calls.length, 4, "no fallback or second audit call");
});
test("unauthorized and unsupported actions never invoke the service", async () => {
  const blocked = harness({ authorized: false }), invalid = harness();
  assert.equal((await blocked.decide("resolved")).status, 403);
  assert.equal((await invalid.decide("open")).status, 400);
  assert.deepEqual([blocked.calls, invalid.calls], [[], []]);
});
