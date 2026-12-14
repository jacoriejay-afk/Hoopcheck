/* eslint-disable @typescript-eslint/no-require-imports -- Local browser fixture only. */
const assert = require("node:assert/strict");
const { mkdir } = require("node:fs/promises");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const { chromium } = require("playwright");

const origins = process.argv.slice(2).map(value => new URL(value));
assert.ok(origins.length > 0 && origins.every(url => url.protocol === "http:" && url.hostname === "127.0.0.1"),
  "Supply the localhost origins of one or more Expo web exports");

const uid = "11111111-1111-4111-8111-111111111111";
const postId = "11111111-1111-4111-8111-111111111112";
const user = { id: uid, aud: "authenticated", role: "authenticated", email: "launch-fixture@example.test", user_metadata: {} };
const exp = Math.floor(Date.now() / 1000) + 3600;
const token = [
  Buffer.from('{"alg":"HS256"}').toString("base64url"),
  Buffer.from(JSON.stringify({ sub: uid, aud: "authenticated", role: "authenticated", exp })).toString("base64url"),
  "fixture",
].join(".");
const account = {
  user: { id: uid, displayName: "Launch Fixture", accountType: "fan" },
  entitlements: { tier: "pro", hasPaidMembership: true, canReadHoopFeed: true, canWriteHoopFeed: true, canUseLiveGameHub: true, canUseLiveGameChat: true, canSwitchBasketballSide: true, canUseFanGroups: true },
};
const post = { id: postId, author_id: uid, body: "Launch fixture post", post_kind: "discussion",
  created_at: new Date().toISOString(), profiles: { display_name: "Launch Fixture", account_type: "fan" } };
const team = { id: "11111111-1111-4111-8111-111111111113", name: "Atlas Hoops", country: "France" };
const rounds = Number(process.env.LAUNCH_ROUNDS ?? 5);
assert.ok(Number.isInteger(rounds) && rounds > 0);
const output = process.env.LAUNCH_SCREENSHOTS;

async function sample(browser, origin, scenario, capture) {
  const first = scenario.startsWith("first");
  const offline = scenario.endsWith("offline");
  const slow = scenario.includes("slow");
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  let page;
  try {
    let bootstrapRequests = 0;
    let directoryRequests = 0;
    const errors = [];
    await context.routeWebSocket("**/*", socket => socket.close());
    await context.addInitScript(({ first, offline, token, user, exp }) => {
      if (offline) Object.defineProperty(navigator, "onLine", { get: () => false });
      if (first) return;
      localStorage.setItem("sb-fixture-auth-token", JSON.stringify({
        access_token: token, refresh_token: "fixture", token_type: "bearer", expires_at: exp, user,
      }));
      localStorage.setItem("hoopcheck:device-preferences:v1", JSON.stringify({ haptics: false, appLock: false, onboardingDone: true }));
    }, { first, offline, token, user, exp });
    await context.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin === origin.origin) return route.continue();
      if (offline || !["fixture.supabase.co", "api.test"].includes(url.hostname)) return route.abort("internetdisconnected");
      const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "content-type": "application/json" };
      if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      if (slow) await new Promise(resolve => setTimeout(resolve, 350));
      let body = [];
      if (url.pathname === "/api/mobile/bootstrap") { bootstrapRequests++; body = account; }
      else if (url.pathname === "/auth/v1/user") body = { ...user, factors: [] };
      else if (url.pathname === "/rest/v1/feed_posts") body = [post];
      else if (url.pathname === "/rest/v1/profiles" && url.searchParams.get("select") === "preferred_basketball_side") body = { preferred_basketball_side: "mens" };
      else if (url.pathname === "/rest/v1/teams" && url.searchParams.get("or")?.includes("ilike")) {
        directoryRequests++;
        body = [{ ...team, name: url.searchParams.get("or").includes("Other") ? "Other Hoops" : team.name }];
      }
      return route.fulfill({ status: 200, headers, body: JSON.stringify(body) });
    });

    page = await context.newPage();
    page.setDefaultTimeout(15_000);
    page.on("pageerror", error => errors.push(error.message));
    const start = performance.now();
    await page.goto(origin.origin, { waitUntil: "domcontentloaded" });
    if (first) {
      await page.getByRole("button", { name: "Skip", exact: true }).waitFor();
    } else if (offline) {
      await page.getByRole("button", { name: "Try again", exact: true }).waitFor();
      assert.equal(bootstrapRequests, 0);
    } else {
      await page.getByRole("heading", { name: "Welcome back, Launch Fixture", exact: true }).waitFor();
    }
    const result = { startupMs: Math.round(performance.now() - start) };
    if (first) {
      await page.getByRole("button", { name: "Skip", exact: true }).click();
      await page.getByRole("button", { name: "Sign in", exact: true }).waitFor();
    }
    if (capture && output) await page.screenshot({ path: path.join(output, `${origin.port}-${scenario}.png`) });

    if (scenario === "returning") {
      const enterFeed = async () => {
        await page.getByRole("tab", { name: "HoopFeed", exact: true }).click();
        await page.getByRole("tab", { name: "All posts", exact: true }).waitFor();
        await page.getByTestId(`feed-post-${postId}`).getByText(post.body, { exact: true }).waitFor();
      };
      await enterFeed();
      await page.getByRole("tab", { name: "Home", exact: true }).click();
      await page.getByRole("heading", { name: "Welcome back, Launch Fixture", exact: true }).waitFor();
      const warm = performance.now();
      await enterFeed();
      result.warmFeedMs = Math.round(performance.now() - warm);
      result.bootstrapRequests = bootstrapRequests;
      const devtools = await context.newCDPSession(page);
      const heap = await devtools.send("Runtime.getHeapUsage");
      result.warmFeedHeapMiB = Math.round(heap.usedSize / (1024 * 1024) * 10) / 10;
      await devtools.detach();
      if (capture && output) await page.screenshot({ path: path.join(output, `${origin.port}-feed.png`) });
      await page.getByRole("tab", { name: "Search", exact: true }).click();
      const input = page.getByRole("textbox", { name: "Search basketball directory", exact: true });
      for (const [term, name] of [["Atlas", "Atlas Hoops"], ["Other", "Other Hoops"], ["Atlas", "Atlas Hoops"]]) {
        await input.fill(term);
        await page.getByText(name, { exact: true }).waitFor();
      }
      result.directoryRequests = directoryRequests;
      if (capture && output) {
        await page.screenshot({ path: path.join(output, `${origin.port}-search.png`) });
        await page.getByRole("tab", { name: "Home", exact: true }).click();
        await page.getByRole("link", { name: "Open HoopGroups communities", exact: true }).click();
        await page.getByRole("heading", { name: "HoopGroups Communities", exact: true }).waitFor();
        await page.screenshot({ path: path.join(output, `${origin.port}-hoopgroups.png`) });
      }
    }
    assert.deepEqual(errors, []);
    return result;
  } catch (error) {
    if (page) console.error(scenario, origin.origin, page.url(), (await page.locator("body").innerText()).slice(0, 600));
    throw error;
  } finally {
    await context.close();
  }
}

(async () => {
  if (output) await mkdir(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium",
    headless: true, args: ["--no-sandbox"] });
  try {
    const results = Object.fromEntries(origins.map(origin => [origin.origin, {}]));
    for (const scenario of ["first", "returning", "returning-slow", "first-offline", "returning-offline"]) {
      for (let round = 0; round < rounds; round++) {
        for (const origin of round % 2 ? [...origins].reverse() : origins) {
          const row = results[origin.origin];
          (row[scenario] ??= []).push(await sample(browser, origin, scenario, round === 0));
        }
      }
    }
    console.log(JSON.stringify(results, null, 2));
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
