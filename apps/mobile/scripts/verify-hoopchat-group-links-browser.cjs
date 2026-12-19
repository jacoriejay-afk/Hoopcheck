/* eslint-disable @typescript-eslint/no-require-imports -- Local Expo fixture only. */
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const { capture, viewport } = require("./compact-layout.cjs");
const base = process.env.NATIVE_TEST_URL || "http://127.0.0.1:8096";
const origin = new URL(base).origin;
if (!["localhost", "127.0.0.1"].includes(new URL(base).hostname)) throw Error("Local fixture only");
const output = process.env.HOOPCHAT_GROUP_SCREENSHOTS || "/tmp/hoopcheck-native-ui";
const uuid = n => `11111111-1111-4111-8111-${String(n).padStart(12,"0")}`;
const uid = uuid(1);
const user = { id: uid, aud: "authenticated", email: "fixture@example.test", user_metadata: {} };
const group = { id: uuid(2), slug: "film-room", name: "Courtside Film Room", category: "players", description: "Break down game film with other HoopCheck players.", owner_id: uuid(6), accent_color: "orange", icon_key: "basketball" };
const channel = { id: uuid(3), space_id: group.id, slug: "fourth-quarter", name: "Fourth quarter breakdowns", sort_index: 0 };
const hidden = { id: uuid(4), space_id: group.id, slug: "private", name: "Uninvited private channel", sort_index: 1 };
const body = "Fixture: watch the weak-side rotation before the last possession.";
const invitation = { id: uuid(9), group_name: "Invitation-only film group", expires_at: "2027-01-01T00:00:00.000Z" };

async function verify(browser, theme, revoke) {
  const context = await browser.newContext({ viewport, colorScheme: theme });
  const exp = Math.floor(Date.now() / 1000) + 3600;
  const token = Buffer.from('{"alg":"HS256"}').toString("base64url") + "." + Buffer.from(JSON.stringify({ sub: uid, exp, role: "authenticated" })).toString("base64url") + ".fixture";
  let member = true, joinedReads = 0, membershipReads = 0, postReads = 0, accessReads = 0;
  const errors = [];
  await context.routeWebSocket("**/*", socket => socket.close());
  await context.route("**/*", async route => {
    const req = route.request(), url = new URL(req.url());
    if (url.origin === origin) return route.continue();
    const json = (data, status = 200) => route.fulfill({ status, contentType: "application/json", headers: { "access-control-allow-origin": "*", "access-control-allow-headers": "*" }, body: JSON.stringify(data) });
    if (req.method() === "OPTIONS") return json({});
    if (url.hostname === "api.test" && url.pathname === "/api/mobile/bootstrap") {
      return json({ user: { id: uid, displayName: "Fixture Player", accountType: "player" },
        entitlements: { tier: "free", hasPaidMembership: false, canReadHoopFeed: false, canWriteHoopFeed: false, canUseLiveGameHub: false, canUseLiveGameChat: false, canSwitchBasketballSide: false, canUseFanGroups: false } });
    }
    if (url.hostname === "fixture.supabase.co") {
      const routeName = url.pathname.split("/").pop(), select = url.searchParams.get("select") || "";
      if (url.pathname === "/auth/v1/user") return json(user);
      if (routeName === "notifications" && req.method() === "HEAD") {
        return route.fulfill({status:200,headers:{"access-control-allow-origin":"*","access-control-expose-headers":"content-range","content-range":"*/0"}});
      }
      if (routeName === "get_own_profile") return json({ id: uid, account_type: "player", display_name: "Fixture Player", preferred_language: "en" });
      if (["user_blocks", "hoop_group_blocks", "player_contact_requests", "player_contact_messages", "profiles"].includes(routeName)) return json([]);
      if (routeName === "hoop_group_access_snapshot") {
        const {p_space: space_id} = req.postDataJSON();
        assert.ok(space_id === group.id || space_id === null);
        assert.equal(req.headers().authorization, "Bearer " + token);
        accessReads++;
        return json({space_id, is_owner:false, can_moderate:false, members:[], contacts:[], private_channels:[],
          banned:[], invitations:[], pending_invites:[], queue:[]});
      }
      if (routeName === "hoop_group_invitation_detail") {
        assert.equal(req.postDataJSON().p_invite, invitation.id);
        assert.equal(req.headers().authorization, "Bearer " + token);
        return json(invitation);
      }
      if (routeName === "hoop_group_directory_page") {
        const input = req.postDataJSON();
        if (input.p_mode === "joined") {
          assert.equal(req.headers().authorization, "Bearer " + token);
          joinedReads++;
        }
        return json({ rows: input.p_mode === "joined" && !member ? [] : [{ ...group, joined: member }], channels: member ? [channel] : [], has_more: false });
      }
      if (routeName === "hoop_group_channels") {
        if (url.searchParams.get("id") !== "eq." + channel.id) return json(null);
        return json(select.includes("visibility") ? { id: channel.id, space_id: group.id, visibility: "private" } : channel);
      }
      if (routeName === "hoop_group_spaces") return json(select.includes("visibility") ? { id: group.id, visibility: "public" } : group);
      if (routeName === "hoop_group_members") {
        membershipReads++;
        assert.equal(url.searchParams.get("user_id"), "eq." + uid);
        return json(member ? { space_id: group.id, user_id: uid } : null);
      }
      if (routeName === "hoop_group_posts") {
        postReads++;
        assert.ok(member);
        if (req.method() === "POST") {
          const attempted = req.postDataJSON();
          assert.equal(attempted.channel_id, channel.id);
          assert.equal(attempted.body, "Fixture draft");
          return json({code:"P0001",message:"Fixture slow mode"},400);
        }
        assert.equal(url.searchParams.get("channel_id"), "eq." + channel.id);
        if (url.searchParams.has("id")) return json(null);
        return json([{ id: uuid(8), author_id: uuid(6), body, moderation_status: "approved", created_at: "2026-12-01T00:00:00.000Z", ...(select.includes("was_reply") ? { was_reply: false, reply_to_id: null } : {}) }]);
      }
    }
    errors.push(`Unexpected request: ${req.method()} ${url.origin}${url.pathname}`);
    return json([], 404);
  });
  await context.addInitScript(({ token, user, exp, theme }) => {
    localStorage.setItem("sb-fixture-auth-token", JSON.stringify({ access_token: token, refresh_token: "fixture", token_type: "bearer", expires_at: exp, user }));
    localStorage.setItem("hoopcheck:device-preferences:v1", JSON.stringify({ appLock: false, haptics: false, onboardingDone: true, theme }));
  }, { token, user, exp, theme });
  const page = await context.newPage();
  page.on("pageerror", error => errors.push(error.message));
  try {
    await page.goto(`${base}/messages`);
    await page.getByRole("tab", { name: "Groups", exact: true }).click();
    const row = page.getByRole("link", { name: `${group.name}, ${channel.name}`, exact: true });
    await row.waitFor();
    assert.ok(joinedReads > 0);
    assert.equal(await page.getByText(hidden.name, { exact: true }).count(), 0);
    assert.equal(await page.getByText(body, { exact: true }).count(), 0);
    assert.equal(postReads, 0, "Browsing the joined channel directory must never read posts");
    if (!revoke) await capture(page, { path: `${output}/hoopchat-group-channels-${theme}.png`, fullPage: true });
    if (revoke) member = false;
    await row.click();
    await page.waitForURL(url => url.pathname === "/hoopgroups" && url.searchParams.get("discussion") === channel.id);
    if (revoke) {
      await page.getByText("This discussion is no longer available.", { exact: true }).waitFor();
      assert.ok(membershipReads > 0, "Opening an inbox row must recheck membership");
      assert.equal(postReads, 0);
      assert.equal(await page.getByText(body, { exact: true }).count(), 0);
    } else {
      await page.getByText(body, { exact: true }).waitFor();
      assert.ok(membershipReads > 0);
      assert.ok(postReads > 0);
      assert.equal(accessReads, 0, "Opening the discussion keeps private access settings closed");
      assert.equal(await page.getByTestId("hoopgroups-composer").count(), 0);
      assert.equal(await page.getByRole("button", {name:"Leave group",exact:true}).count(), 0);
      await capture(page, { path: `${output}/hoopchat-group-thread-${theme}.png`, fullPage: true });
      const access = page.getByRole("button", { name: "Community access & invitations", exact: true });
      await access.click();
      await page.getByText("No pending invitations.", {exact:true}).waitFor();
      await page.getByRole("button", {name:"Leave group",exact:true}).waitFor();
      assert.ok(accessReads > 0, "Opening access loads invitations without a separate refresh");
      assert.equal(await page.getByLabel("Private channel name", {exact:true}).count(), 0);
      await access.click();
      await page.getByTestId("hoopgroups-access-details").waitFor({state:"hidden"});

      const openComposer = page.getByTestId("hoopgroups-open-composer");
      await openComposer.click();
      const composer = page.getByTestId("hoopgroups-composer");
      const input = composer.getByRole("textbox", { name: "Message in " + channel.name });
      await input.fill("Fixture draft");
      await composer.getByRole("button", { name: "Close", exact: true }).click();
      await composer.waitFor({state:"hidden"});
      await openComposer.click();
      assert.equal(await input.inputValue(), "Fixture draft");
      await composer.getByRole("button", {name:"Submit for review",exact:true}).click();
      await page.getByTestId("hoopgroups-submit-error").getByRole("alert").getByText(/Message not confirmed/).waitFor();
      assert.equal(await input.inputValue(), "Fixture draft");
      await page.getByRole("button", {name:"Back",exact:true}).click();
      await row.click();
      await openComposer.click();
      assert.equal(await input.inputValue(), "Fixture draft");

      await page.goto(`${base}/hoopgroups?invitation=${invitation.id}`);
      await page.getByText(invitation.group_name, {exact:false}).waitFor();
      await page.getByRole("button", {name:"Accept",exact:true}).waitFor();
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${theme}: ${revoke ? "stale membership cannot open a thread or read posts" : "joined channel opens verified HoopGroups discussion"}`);
  } catch (error) {
    console.log("Fixture failed", page.url(), await page.locator("body").innerText(), errors);
    throw error;
  } finally { await context.close(); }
}

(async () => {
  fs.mkdirSync(output, { recursive: true });
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || "/usr/bin/chromium", headless: true, args: ["--no-sandbox"] });
  try { await verify(browser, "light", false); await verify(browser, "dark", false); await verify(browser, "light", true); }
  finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
