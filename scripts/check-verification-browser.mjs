import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = new URL(process.env.THEME_TEST_BASE_URL || "http://127.0.0.1:3000");
assert.ok(["127.0.0.1", "localhost"].includes(base.hostname), "Use the loopback fixture only");

const browser = await chromium.launch({
  ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : { channel: "chrome" }),
  headless: true,
  args: ["--no-sandbox"],
});
const target = "/verification?identity=complete";

try {
  const guest = await browser.newContext();
  try {
    const page = await guest.newPage();
    // The server or hydrated client may redirect before the first navigation
    // finishes. Only suppress a superseded navigation, never a real failure.
    try {
      await page.goto(new URL(target, base).href, { waitUntil: "commit" });
    } catch (error) {
      if (!(error instanceof Error) || !error.message.includes("net::ERR_ABORTED")) throw error;
    }
    await page.getByRole("heading", { name: "Return to HoopCheck" }).waitFor();
    assert.match(await page.locator("main").innerText(), /Returning does not confirm verification/);
    assert.equal(await page.getByRole("button", { name: "Submit for review" }).count(), 0);
    const returned = new URL(page.url());
    assert.equal(returned.origin, base.origin);
    assert.equal(returned.pathname, "/verification");
    await page.goto(new URL("/verification", base).href, { waitUntil: "commit" }).catch(error => {
      if (!(error instanceof Error) || !error.message.includes("net::ERR_ABORTED")) throw error;
    });
    await page.locator('input[type="email"]').first().waitFor({ state: "visible" });
    const destination = new URL(page.url());
    assert.equal(destination.origin, base.origin);
    assert.equal(destination.pathname, "/login");
    assert.equal(destination.searchParams.get("returnTo"), "/verification");
    console.log("PASS: neutral app return and ordinary verification login are distinct");
  } finally {
    await guest.close();
  }

  const id = "11111111-1111-4111-8111-111111111111";
  const now = Math.floor(Date.now() / 1000);
  const user = { id, aud: "authenticated", role: "authenticated", email: "verification@hoopcheck.invalid", app_metadata: {}, user_metadata: {} };
  const token = "eyJhbGciOiJIUzI1NiJ9." + Buffer.from(JSON.stringify({ sub: id, exp: now + 3600 })).toString("base64url") + ".fixture";
  const session = { access_token: token, refresh_token: "fixture-refresh", token_type: "bearer", expires_at: now + 3600, user };
  const player = await browser.newContext({ serviceWorkers: "block" });
  try {
    await player.addCookies([{ name: "sb-ci-auth-token", value: "base64-" + Buffer.from(JSON.stringify(session)).toString("base64url"), url: base.origin }]);
    let profileAvailable = false;
    let submitted = 0;
    await player.route("https://ci.invalid/**", async route => {
      const req = route.request();
      const url = new URL(req.url());
      const headers = {
        "access-control-allow-origin": base.origin,
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": req.headers()["access-control-request-headers"] || "*",
      };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      const reply = (json, status = 200) => route.fulfill({ json, status, headers });
      if (url.pathname === "/auth/v1/user") return reply(user);
      if (url.pathname === "/rest/v1/profiles") {
        if (!profileAvailable) return reply({ message: "Fixture profile lookup failed" }, 503);
        return reply({ account_type: "player", basketball_type: "mens", identity_verification_status: "not_started" });
      }
      if (url.pathname === "/rest/v1/player_verification_requests") {
        assert.equal(req.headers().authorization, "Bearer " + token);
        if (req.method() === "POST") {
          const request = req.postDataJSON();
          assert.equal(request.user_id, id);
          assert.equal(request.evidence_url, "https://example.test/roster");
          submitted++;
          // Keep the first write in flight while duplicate form events arrive.
          await new Promise(resolve=>setTimeout(resolve,250));
          // Simulate an ambiguous response after the write actually committed.
          return reply({message:"Fixture response lost after commit"},503);
        }
        assert.equal(url.searchParams.get("user_id"), "eq." + id);
        return reply({ status: submitted ? "pending" : null });
      }
      return reply([]);
    });
    await player.route("**/api/verification/identity", route => {
      assert.equal(route.request().method(), "GET");
      assert.equal(route.request().headers().authorization, "Bearer " + token);
      return route.fulfill({ status: 503, json: { error: "Fixture provider unavailable" } });
    });
    const page = await player.newPage();
    await page.goto(new URL(target, base).href);
    await page.getByRole("alert").filter({ hasText: "Unable to load the Verification Center" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Submit for review" }).count(), 0);
    profileAvailable = true;
    await page.getByRole("button", { name: "Retry verification" }).click();
    await page.getByRole("status").filter({ hasText: "Your last saved status is shown" }).waitFor();
    await page.getByRole("button", { name: "Add basketball evidence" }).click();
    await page.getByRole("textbox", { name: /Proof \/ public basketball link/ }).fill("https://example.test/roster");
    await page.getByRole("button", { name: "Submit for review" }).evaluate(button=>{
      const form=button.closest("form");
      assertForm(form);
      function assertForm(value){if(!value)throw Error("Missing verification form");}
      // Dispatch twice synchronously, before React can disable the control.
      form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));
      form.dispatchEvent(new Event("submit",{bubbles:true,cancelable:true}));
    });
    await page.getByRole("heading", { name: "Request under review" }).waitFor();
    await page.getByRole("status").filter({hasText:"Your saved verification request has been confirmed."}).waitFor();
    assert.equal(submitted, 1);
    await page.reload();
    await page.getByRole("heading", { name: "Request under review" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "Submit for review" }).count(), 0);
    console.log("PASS: profile retry, provider outage recovery, owner-bound submission and pending-state readback");
  } finally {
    await player.close();
  }
} finally {
  await browser.close();
}

