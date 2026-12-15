import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import { NextRequest, NextResponse } from "next/server.js";
import ts from "typescript";

const nativeRequire = createRequire(import.meta.url);
function load(path, mocks = {}) {
  const source = readFileSync(new URL(path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const loaded = { exports: {} };
  new Function("require", "module", "exports", outputText)(
    (name) => Object.hasOwn(mocks, name) ? mocks[name] : nativeRequire(name), loaded, loaded.exports,
  );
  return loaded.exports;
}
const auth = load("../lib/google-auth.ts");
const safe = load("../lib/auth/login-return.ts", { "../onboarding-boundary": load("../lib/onboarding-boundary.ts") });
const { GOOGLE_RETURN_COOKIE_PATH } = auth;
const cookie = "hoopcheck-google-return";
const origin = "https://hoopcheck.online";
const schedule = "/live-games?tab=past&gender=women#results";
function fixture({ required = false, newUser = false, profile = true, claims = true, mfaError = false } = {}) {
  const calls = [];
  const { GET } = load("../app/auth/callback/route.ts", {
    "next/server": { NextResponse },
    "../../../lib/google-auth": auth,
    "../../../lib/auth/login-return": safe,
    "../../../lib/ambassador/server": { getActiveReferral: async () => null },
    "../../../lib/server/mfa-enforcement": { requestMfaState: async () => { calls.push("mfa"); if (mfaError) throw new Error("MFA unavailable"); return { required }; } },
    "../../../lib/server/supabase-auth": { createAuthClient: async () => ({
      auth: {
        exchangeCodeForSession: async () => { calls.push("exchange"); return { data: { session: { access_token: "fixture-token", user: { id: "fixture-owner" } } } }; },
        getClaims: async () => ({ data: claims ? { claims: { sub: "fixture-owner", role: newUser ? auth.GOOGLE_SIGNUP_ROLE : "authenticated" } } : null }),
        signOut: async () => { calls.push("signOut"); },
      },
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profile ? { id: "fixture-owner" } : null }) }) }) }),
    }) },
  });
  return { calls, async request(destination, query = "code=fixture") {
    const req = new NextRequest(origin + "/auth/callback?" + query,
      destination == null ? {} : { headers: { cookie: cookie + "=" + encodeURIComponent(destination) } });
    const res = await GET(req);
    assert.equal(res.status, 307);
    assert.equal(res.cookies.get(cookie)?.value, "");
    assert.equal(res.cookies.get(cookie)?.path, GOOGLE_RETURN_COOKIE_PATH);
    return { target: new URL(res.headers.get("location")), res };
  } };
}

test("verified existing Google user returns to the exact schedule with filters", async () => {
  const f = fixture();
  const { target } = await f.request(schedule);
  assert.equal(target.href, origin + schedule);
  assert.deepEqual(f.calls, ["exchange", "mfa"]);
});

test("MFA retains the schedule without skipping verification", async () => {
  const { target } = await fixture({ required: true }).request(schedule);
  assert.equal(target.pathname, "/auth/verify");
  assert.equal(target.searchParams.get("returnTo"), schedule);
});

test("no hint defaults to the dashboard, and new Google accounts still require setup", async () => {
  assert.equal((await fixture().request(null)).target.pathname, "/dashboard");
  const { target, res } = await fixture({ newUser: true }).request(schedule);
  assert.equal(target.pathname, auth.GOOGLE_SIGNUP_PATH);
  assert.equal(res.cookies.get(auth.GOOGLE_SIGNUP_COOKIE)?.httpOnly, true);
});

test("cancellation and unverified or missing profiles stay on login", async () => {
  const canceled = fixture();
  assert.equal((await canceled.request(schedule, "error=access_denied")).target.searchParams.get("returnTo"), schedule);
  assert.deepEqual(canceled.calls, []);
  for (const f of [fixture({ claims: false }), fixture({ profile: false }), fixture({ mfaError: true })]) {
    const { target } = await f.request(schedule);
    assert.equal(target.pathname, "/login");
    assert.ok(target.searchParams.has("google_error"));
    assert.ok(f.calls.includes("signOut"));
  }
});

test("only a bounded internal page is a valid login return", async () => {
  for (const value of ["https://example.org/", "//example.org/", "/auth/verify", "/signup", "/api/status", "/x/../login", "/" + "a".repeat(769)]) {
    assert.equal(safe.safeLoginReturn(value, origin), "", value);
    assert.equal((await fixture().request(value)).target.href, origin + "/dashboard");
  }
});
