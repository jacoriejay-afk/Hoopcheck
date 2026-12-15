import assert from "node:assert/strict";
import { chromium } from "playwright";

const baseURL = process.env.THEME_TEST_BASE_URL || "http://127.0.0.1:3000";
const captures = process.env.HOOPCHAT_SCREENSHOT_DIR;
const testReadSync = process.env.HOOPCHECK_TEST_CHAT_READ_SYNC === "true";
if (testReadSync && !["127.0.0.1", "localhost"].includes(new URL(baseURL).hostname)) {
  throw Error("Use a loopback server for the read-sync fixture.");
}
const uid = "11111111-1111-4111-8111-111111111111";
const peer = "22222222-2222-4222-8222-222222222222";
const other = "33333333-3333-4333-8333-333333333333";
const thread = "44444444-4444-4444-8444-444444444444";
const requester = "66666666-6666-4666-8666-666666666666";
const pendingThread = "77777777-7777-4777-8777-777777777777";
const deniedThread = "55555555-5555-4555-8555-555555555555";
const created_at = "2026-11-25T12:00:00+00:00";
const user = { id: uid, aud: "authenticated", role: "authenticated", app_metadata: {}, user_metadata: {}, created_at };
const exp = Math.floor(Date.now() / 1000) + 3600;
const part = value => Buffer.from(JSON.stringify(value)).toString("base64url");
const token = `${part({ alg: "HS256" })}.${part({ sub: uid, role: user.role, exp })}.fixture`;
const session = { user, access_token: token, refresh_token: "fixture-refresh", token_type: "bearer", expires_at: exp, expires_in: 3600 };
const requests = [
  { id: thread, requester_id: uid, player_id: peer, status: "accepted", message: null, created_at },
  { id: pendingThread, requester_id: requester, player_id: uid, status: "pending", message: "Would you be open to talking game film?", created_at },
  { id: deniedThread, requester_id: uid, player_id: other, status: "accepted", message: null, created_at },
];
const messages = Array.from({ length: 51 }, (_, index) => ({
  id: `aaaaaaaa-aaaa-4aaa-8aaa-${(51 - index).toString(16).padStart(12, "0")}`,
  request_id: thread, sender_id: peer, body: `Fixture message ${index + 1}`, created_at,
}));
const scopedReads = [];
// Keep the outage active until the test observes the manual retry control.
// Realtime/focus refreshes must not silently consume a one-shot fixture failure.
let historyUnavailable = true;
let blocks = [];
let peerBlockedOnSelection = false;
const reports = [], blockWrites = [], messageWrites = [];
const markerWrites = [];
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : { channel: "chrome" }),
  headless: true, args: ["--no-sandbox"],
});

try {
  const context = await browser.newContext({ viewport: { width: 390, height: 850 }, serviceWorkers: "block" });
  await context.addCookies([{ name: "sb-ci-auth-token", value: "base64-" + part(session), url: baseURL }]);
  const page = await context.newPage();
  await page.route("https://ci.invalid/**", async route => {
    const request = route.request();
    const url = new URL(request.url());
    const query = url.searchParams;
    const headers = {
      "access-control-allow-origin": baseURL,
      "access-control-allow-methods": "GET,POST,OPTIONS",
      "access-control-allow-headers": request.headers()["access-control-request-headers"] || "*",
    };
    if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    let data = [];
    let status = 200;
    if (url.pathname === "/auth/v1/user") data = user;
    if (url.pathname.endsWith("/rpc/get_hoopchat_unread")) {
      assert.equal(testReadSync, true);
      assert.equal(request.headers().authorization, `Bearer ${token}`);
      const { p_request_ids } = request.postDataJSON();
      assert.ok(p_request_ids.every(id => [thread, deniedThread, pendingThread].includes(id)));
      data = p_request_ids.includes(thread) ? [{ request_id: thread, unread_count: markerWrites.length ? 0 : 7 }] : [];
    }
    if (url.pathname.endsWith("/rpc/mark_hoopchat_read")) {
      assert.equal(testReadSync, true);
      assert.equal(request.headers().authorization, `Bearer ${token}`);
      markerWrites.push(request.postDataJSON());
      data = true;
    }
    if (url.pathname.endsWith("/player_contact_requests")) {
      // Simulate a thread revoked after loading the inbox.
      data = query.has("id") ? (query.get("id") === `eq.${thread}` ? [requests[0]] : []) : requests;
    }
    if (url.pathname.endsWith("/support_tickets") && request.method() === "POST") {
      assert.equal(request.headers().authorization, `Bearer ${token}`);
      reports.push(request.postDataJSON());
      return route.fulfill({ status: 201, headers, json: [] });
    }
    if (url.pathname.endsWith("/user_blocks") && request.method() === "POST") {
      assert.equal(request.headers().authorization, `Bearer ${token}`);
      const row = request.postDataJSON();
      assert.deepEqual(row, { blocker_id: uid, blocked_id: peer });
      blockWrites.push(row); blocks.push({ blocked_id: row.blocked_id });
      return route.fulfill({ status: 201, headers, json: [] });
    }
    if (url.pathname.endsWith("/user_blocks") && query.get("blocker_id") === `eq.${uid}`) {
      data = blocks.filter(row => !query.has("blocked_id") || query.get("blocked_id") === `eq.${row.blocked_id}`);
      if (peerBlockedOnSelection && query.get("blocked_id") === `eq.${peer}`) data = [{ blocked_id: peer }];
    }
    if (url.pathname.endsWith("/profiles") && query.get("id")?.startsWith("in.")) {
      data = [{ id: peer, display_name: "Fixture Teammate" }, { id: other, display_name: "Fixture Revoked" }, { id: requester, display_name: "Fixture Prospect" }];
    }
    if (url.pathname.endsWith("/player_contact_messages") && request.method() === "POST") {
      messageWrites.push(request.postDataJSON());
      return route.fulfill({ status: 201, headers, json: [] });
    }
    if (url.pathname.endsWith("/player_contact_messages") && query.has("request_id")) {
      if (!query.get("request_id").startsWith("eq.")) data = messages.slice(0, 1);
      else if (historyUnavailable) {
        status = 503;
        data = { message: "Temporary fixture outage" };
      } else data = query.has("or") ? messages.slice(50) : messages.slice(0, 50);
      scopedReads.push({ id: query.get("request_id"), order: query.get("order"), cursor: query.get("or"), bearer: request.headers().authorization, status });
    }
    await route.fulfill({ status, headers, json: data });
  });
  await page.goto(`${baseURL}/messages?thread=${thread}`);
  const history = page.getByRole("log");
  const inbox = page.getByRole("navigation", { name: "Conversations" });
  const teammateThread = inbox.getByRole("button", { name: /Fixture Teammate/ });
  const loadOlder = history.getByRole("button", { name: "Load older messages" });
  const retry = history.getByRole("button", { name: "Retry history" });
  await retry.waitFor({ state: "visible" });
  assert.ok(scopedReads.some(read => read.id === `eq.${thread}` && read.status === 503), "Retry must follow an observed scoped failure");
  historyUnavailable = false;
  await retry.click();
  await loadOlder.click();
  await history.getByText("Fixture message 51", { exact: true }).waitFor();
  if(captures) {
    for (const theme of ["dark","light"]) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.evaluate(value => {document.documentElement.classList.remove("theme-light","theme-dark");document.documentElement.classList.add("theme-"+value);}, theme);
      await page.screenshot({path: `${captures}/HoopChat-conversation-${theme}.png`});
    }
  }
  assert.equal(await history.locator("article").count(), 51);
  const pages = scopedReads.filter(read => read.id.startsWith("eq."));
  assert.ok(pages.some(read => read.status === 503));
  assert.ok(pages.every(read => read.id === `eq.${thread}` && read.order === "created_at.desc,id.desc" && read.bearer === `Bearer ${token}`));
  const successful = pages.filter(read => read.status === 200);
  assert.ok(successful.some(read => !read.cursor), "Initial page must recover");
  assert.ok(successful.some(read => read.cursor?.includes(`id.lt.${messages[49].id}`)), "Older page must use exact cursor");
  const options = page.getByLabel("Conversation options", {exact: true});
  await options.click();
  if (testReadSync) {
    const badge = page.locator(".hc-courtside-unread");
    await page.getByText("7 new in loaded inbox", { exact: true }).waitFor({state:"attached"});
    await page.getByRole("button", { name: "Mark as read", exact: true }).click();
    await badge.waitFor({ state: "detached" });
    assert.deepEqual(markerWrites, [{ p_request_id: thread, p_message_id: messages[0].id }]);
  }
  await options.click();
  const composer = page.locator("#hc-courtside-compose");
  await composer.fill("My unsent reply");
  await history.locator("article").filter({ has: page.getByText("Fixture message 51", { exact: true }) }).getByRole("button", { name: /Quote message from/ }).click();
  assert.equal(await composer.inputValue(), "> Fixture message 51\n\nMy unsent reply");
  assert.equal(messageWrites.length, 0, "Quote action must not publish a message");
  await composer.fill("");
  await options.click();
  const safety = page.getByRole("region", { name: "Conversation safety" });
  await safety.getByRole("button", { name: "Report conversation" }).click();
  await safety.getByLabel("Conversation report reason").fill("Fixture safety concern");
  await safety.getByRole("button", { name: "Submit confidential report" }).click();
  await safety.getByRole("status").filter({ hasText: "Confidential report submitted" }).waitFor();
  assert.equal(reports.length, 1);
  assert.equal(reports[0].requester_id, uid);
  assert.match(reports[0].description, new RegExp(thread));
  assert.match(reports[0].description, new RegExp(peer));
  const back = page.getByRole("button", { name: "Back to inbox" });
  await page.getByRole("button", { name: "Archive on this device" }).click();
  await inbox.getByRole("button", {name: /Fixture Teammate/}).waitFor();
  await page.getByRole("button", {name: "All", exact: true}).click();
  await teammateThread.waitFor({state:"hidden"});
  await page.getByRole("button", {name: "Archived", exact: true}).click();
  await teammateThread.click();
  await options.click();
  await page.getByRole("button", {name: "Restore to inbox"}).click();
  await back.click();
  await page.getByRole("button", {name: "All", exact: true}).click();
  await teammateThread.waitFor();
  if(captures) {
    for (const theme of ["dark","light"]) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.evaluate(value => {document.documentElement.classList.remove("theme-light","theme-dark");document.documentElement.classList.add("theme-"+value);}, theme);
      await page.screenshot({path: `${captures}/HoopChat-inbox-${theme}.png`});
    }
  }
  await page.getByRole("button", {name: "Requests", exact: true}).click();
  await inbox.getByRole("button", {name: /Fixture Prospect/}).click();
  await history.getByText("Would you be open to talking game film?",{exact:true}).waitFor();
  assert.equal(await composer.count(),0,"Pending contacts cannot compose a private message");
  if(captures) {
    for (const theme of ["dark","light"]) {
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.evaluate(value => {document.documentElement.classList.remove("theme-light","theme-dark");document.documentElement.classList.add("theme-"+value);}, theme);
      await page.screenshot({path: `${captures}/HoopChat-request-${theme}.png`});
    }
  }
  await back.click();
  await page.getByRole("button", {name: "All", exact: true}).click();
  const searchbox=page.getByRole("searchbox");
  await searchbox.fill("no-such-checked-conversation");
  await inbox.getByRole("status").filter({hasText:"No matching conversations"}).waitFor();
  assert.equal(await inbox.getByText("Your courtside is open",{exact:true}).count(),0);
  await searchbox.fill("Fixture");
  await inbox.getByRole("button", { name: /Fixture Revoked/ }).click();
  await history.getByText("Conversation unavailable.", { exact: true }).waitFor();
  assert.equal(await history.locator("article").count(), 0);
  assert.ok(!scopedReads.some(read => read.id === `eq.${deniedThread}`));
  await options.click();
  await safety.getByRole("button", { name: "Report conversation" }).click();
  await safety.getByLabel("Conversation report reason").fill("Revoked thread fixture");
  await safety.getByRole("button", { name: "Submit confidential report" }).click();
  await safety.getByRole("status").filter({ hasText: "Action could not be confirmed" }).waitFor();
  assert.equal(reports.length, 1);
  const beforeBlockedRead = scopedReads.filter(read => read.id === `eq.${thread}`).length;
  // Model a block that occurs after the inbox response but before history
  // authorization. Keep the concurrent inbox refresh independent of this race.
  peerBlockedOnSelection = true;
  await back.click();
  await teammateThread.click();
  await history.getByText(/Check your blocked accounts/).waitFor();
  assert.equal(await history.locator("article").count(), 0);
  assert.equal(scopedReads.filter(read => read.id === `eq.${thread}`).length, beforeBlockedRead, "Blocked selection cannot read new history, including after background refresh");
  peerBlockedOnSelection = false;
  await options.click();
  await safety.getByRole("button", { name: "Block account" }).click();
  await safety.getByRole("button", { name: "Confirm block" }).click();
  await page.getByRole("searchbox").waitFor();
  await teammateThread.waitFor({ state: "detached" });
  assert.equal(blockWrites.length, 1);
  assert.equal(await page.getByText("Fixture message 1", { exact: true }).count(), 0);
  console.log("PASS web HoopChat pagination, retry, narrow inbox navigation and archive, request isolation, fixed caller, participant revocation, confidential report and confirmed block handling");
} finally {
  await browser.close();
}
