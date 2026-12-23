import assert from "node:assert/strict";
import { makeThemeColorMath } from "./lib/theme-color-math.mjs";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";

const releaseGate = (await readFile(new URL("../lib/game-schedule/release.ts", import.meta.url), "utf8")).match(/export const gameSchedulePublished: boolean = (true|false);/);
assert.ok(releaseGate, "Missing Game Schedule release switch");
const gameSchedulePublished = releaseGate[1] === "true";
const publicSchedulePath = path => path === "/live-games" || path === "/fan-live";

const baseURL = process.env.THEME_TEST_BASE_URL || "http://127.0.0.1:3000";
const testLanguage = process.env.THEME_TEST_LANGUAGE || "en";
const args = process.argv.slice(2);
const dashboardOnly = args.length === 1 && args[0] === "--dashboard";
const sweepFilter = args.length === 1 ? /^--route-sweep(?:=(dark|light))?$/.exec(args[0]) : null;
if (args.length && !dashboardOnly && !sweepFilter) throw new Error("Usage: node scripts/theme-browser-check.mjs [--dashboard|--route-sweep[=dark|light]]");
const requestedRoutes = process.env.THEME_TEST_ROUTES?.split(",").map(route => route.trim());
if (requestedRoutes && !sweepFilter) throw new Error("THEME_TEST_ROUTES requires --route-sweep");
const teamFixture = {
  id: "b79a5635-4531-4cc9-981d-103f9b61b9c2",
  name: "A.B.B Ego Spor",
  country: "Türkiye",
  league_name: "Turkish Basketball League",
  league_id: "c8d92f50-20d6-4b13-a6c8-9a7b3c1b2001",
  city: "Istanbul",
  logo_url: "data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 100 100%27%3E%3Crect width=%27100%27 height=%27100%27 rx=%2718%27 fill=%27%23FF5A1F%27/%3E%3Ctext x=%2750%27 y=%2763%27 font-size=%2742%27 font-weight=%27900%27 text-anchor=%27middle%27 fill=%27white%27%3EEG%3C/text%3E%3C/svg%3E",
  logo_bg: "light",
};
const fallbackTeamFixture = {
  id: "a2f9b1c4-92a3-4c89-bdd4-1d8e57a7c8f0",
  name: "Baku Falcons QA",
  country: "Azerbaijan",
  league_name: "QA League",
  league_id: "c8d92f50-20d6-4b13-a6c8-9a7b3c1b2001",
  city: "Baku",
  logo_url: null,
  logo_bg: "transparent",
};
const leagueFixture = {
  id: "c8d92f50-20d6-4b13-a6c8-9a7b3c1b2001",
  name: "Turkish Basketball League",
  country: "Türkiye",
  level: "Top division",
};
const coachFixture = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Coach QA Fixture",
  country: "Azerbaijan",
  city: "Baku",
  current_team_id: teamFixture.id,
  active: true,
};
const artifactsDir = "artifacts/theme-check";
await mkdir(artifactsDir, { recursive: true });
await mkdir(`${artifactsDir}/routes`, { recursive: true });

const userId = "11111111-1111-4111-8111-111111111111";
const user = {
  id: userId,
  aud: "authenticated",
  role: "authenticated",
  email: "theme-test@hoopcheck.invalid",
  app_metadata: { provider: "email", providers: ["email"] },
  user_metadata: { display_name: "Theme Test" },
  created_at: "2026-01-01T00:00:00.000Z",
};
const sessionIssuedAt = Math.floor(Date.now() / 1000);
const sessionJwtPayload = btoa(JSON.stringify({
  sub: userId,
  aud: "authenticated",
  role: "authenticated",
  iat: sessionIssuedAt,
  exp: sessionIssuedAt + 3600,
})).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const session = {
  // Supabase Auth decodes exp from the access-token JWT before accepting a
  // persisted session. A plain fixture string is treated as an invalid token,
  // which triggers refresh and leaves the dashboard stuck in its loading state.
  access_token: `eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.${sessionJwtPayload}.theme-test-signature`,
  refresh_token: "theme-test-refresh-token",
  token_type: "bearer",
  expires_in: 3600,
  expires_at: sessionIssuedAt + 3600,
  user,
};
const profile = {
  id: userId,
  display_name: "Theme Test Player",
  first_name: "Theme",
  last_name: "Test",
  account_type: "player",
  player_verified: true,
  coach_verified: false,
  moderation_status: null,
  moderation_note: null,
  current_country: "Azerbaijan",
  current_country_public: true,
  current_team: "Theme Test Club",
  avatar_url: null,
  theme_preference: "system",
  preferred_language: testLanguage,
  profile_visibility: "public",
  professional_experience: true,
  bio: null,
  position: "Guard",
  years_pro: 1,
  coach_profile_id: null,
  experience_summary: null,
  profile_claimed: true,
  avatar_moderation_status: "approved",
};
const subscription = {
  user_id: userId,
  plan: "pro",
  status: "active",
  access_status: "active",
  current_period_end: null,
  cancel_at_period_end: false,
};
// The integrated app does not authorize HoopFeed from raw subscriptions. Its
// owner-scoped resolver requires a signed bearer request and provider metadata.
const effectiveSubscription = { ...subscription, billing_interval: "month", provider: "stripe" };

let serverReady = false;
for (let attempt = 0; attempt < 60; attempt += 1) {
  try {
    const response = await fetch(baseURL);
    if (response.ok) { serverReady = true; break; }
  } catch {}
  await new Promise((resolve) => setTimeout(resolve, 1000));
}
assert.ok(serverReady, "Next production server did not become ready within 60 seconds.");

const browser = await chromium.launch({ ...(process.env.CHROMIUM_EXECUTABLE_PATH ? { executablePath: process.env.CHROMIUM_EXECUTABLE_PATH } : { channel: "chrome" }), headless: true, args: ["--no-sandbox"] });
const results = [];
try {
  for (const width of args.length ? [] : [390, 1440]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, serviceWorkers: "block" });
    const counts = [];
    const desktopReads = [];
    try {
      await context.route("https://ci.invalid/**", async route => {
        const request = route.request();
        const url = new URL(request.url());
        const headers = {
          "access-control-allow-origin": baseURL,
          "access-control-allow-headers": request.headers()["access-control-request-headers"] || "*",
          "access-control-allow-methods": "GET,HEAD,OPTIONS",
          "access-control-expose-headers": "content-range",
          "content-range": "0-0/120",
        };
        if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
        if (!url.pathname.startsWith("/rest/v1/")) return route.fulfill({ status: 401, headers, json: {} });
        if (request.method() === "HEAD") {
          counts.push([url.pathname, url.searchParams.get("account_type")]);
          return route.fulfill({ status: 200, headers });
        }
        desktopReads.push(url.pathname);
        return route.fulfill({ status: 200, headers, json: [] });
      });
      const page = await context.newPage();
      await page.goto(baseURL + "/");
      await page.getByRole("region", { name: "Live directory totals" }).waitFor();
      await page.waitForLoadState("networkidle");
      assert.equal(counts.length, 5, `Guest at ${width}px: expected one request per directory total`);
      assert.equal(new Set(counts.map(entry => JSON.stringify(entry))).size, 5);
      const desktopReadCount = gameSchedulePublished ? 4 : 3;
      assert.equal(desktopReads.length, width === 390 ? 0 : desktopReadCount, `Guest at ${width}px: desktop-only directory reads`);
      if (width === 1440) {
        // The hidden desktop spotlight must be unmounted, not merely CSS-hidden:
        // its previous team/trust state must never survive a viewport round trip.
        const desktopHero = page.locator(".hc-d3-hero");
        await desktopHero.waitFor({ state: "visible" });
        await page.setViewportSize({ width: 390, height: 844 });
        await desktopHero.waitFor({ state: "detached" });
        await Promise.all([
          page.waitForResponse(response => response.url().includes(gameSchedulePublished ? "/rest/v1/fan_live_games" : "/rest/v1/womens_teams") && response.request().method() === "GET"),
          page.setViewportSize({ width: 1440, height: 844 }),
        ]);
        await desktopHero.waitFor({ state: "visible" });
        await page.waitForLoadState("networkidle");
        assert.equal(desktopReads.length, 2 * desktopReadCount, "Desktop remount must refresh its permitted directory reads");
        if (!gameSchedulePublished) assert.ok(!desktopReads.some(path => path.endsWith("/fan_live_games")), "Public Home must not request held fixtures");
        assert.equal(counts.length, 5, "Viewport changes must not refetch shared directory totals");
      }
    } finally {
      await context.close();
    }
  }
  // Public routes must not expose member-only mobile navigation when there is
  // no session. Keep this separate from the authenticated screenshot fixtures.
  for (const theme of args.length ? [] : ["light", "dark", "system"]) {
    const guestContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      colorScheme: theme === "light" ? "light" : "dark",
      isMobile: true,
      hasTouch: true,
      serviceWorkers: "block",
    });
    const guestPage = await guestContext.newPage();
    await guestContext.addCookies([{ name: "hoopcheck-theme", value: theme, url: baseURL }]);
    await guestPage.addInitScript({
      content: `globalThis.__hoopcheckThemeColorMath = (${makeThemeColorMath.toString()})();`,
    });
    await guestPage.addInitScript((preference) => {
      localStorage.setItem("hoopcheck-theme", preference);
      localStorage.removeItem("sb-ci-auth-token");
    }, theme);
    await guestPage.route("https://ci.invalid/**", async route => {
      const req = route.request();
      const headers = {
        "access-control-allow-origin": baseURL,
        "access-control-allow-credentials": "true",
        "access-control-allow-headers": req.headers()["access-control-request-headers"] || "*",
        "access-control-allow-methods": "GET,POST,OPTIONS",
      };
      if (req.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
      return route.fulfill({ status: 401, headers, contentType: "application/json", body: JSON.stringify({ message: "Guest fixture: no session" }) });
    });
    for (const route of ["/login", "/signup", "/search"]) {
      await guestPage.goto(baseURL + route);
      await guestPage.locator("body").waitFor({ state: "visible" });
      await guestPage.waitForTimeout(400);
      assert.equal(await guestPage.locator("nav.bottom-nav").count(), 0,
        `Guest ${theme} ${route}: member bottom navigation must not render`);
      assert.equal(await guestPage.locator('a.hc-signin-button').count() > 0, true,
        `Guest ${theme} ${route}: sign-in action must be available`);
      if (route === "/login" || route === "/signup") {
        const google = guestPage.getByRole("button", { name: "Continue with Google" });
        const googleBox = await google.boundingBox();
        assert.ok(googleBox && googleBox.height >= 44, `${route}: Google button touch target`);
        const divider = guestPage.locator(".hc-auth-divider");
        assert.ok(await divider.evaluate(node =>
          ["::before", "::after"].every(side => parseFloat(getComputedStyle(node, side).width) > 0)
        ), `${route}: OR divider has two visible rules`);
      }
      if (route === "/login") {
        const password = guestPage.getByLabel("Password", { exact: true });
        const toggle = guestPage.getByRole("button", { name: "Show password" });
        const fieldBox = await password.boundingBox();
        const toggleBox = await toggle.boundingBox();
        assert.ok(fieldBox && toggleBox && toggleBox.x >= fieldBox.x && toggleBox.y >= fieldBox.y &&
          toggleBox.x + toggleBox.width <= fieldBox.x + fieldBox.width &&
          toggleBox.y + toggleBox.height <= fieldBox.y + fieldBox.height,
          `Password toggle fits inside its field: ${JSON.stringify({ fieldBox, toggleBox })}`);
        await toggle.click();
        assert.equal(await password.getAttribute("type"), "text");
        await guestPage.getByRole("button", { name: "Hide password" }).click();
        assert.equal(await password.getAttribute("type"), "password");
      }
    }
    // First-party bio hub: actual built route, local fonts, no anonymous member tabs.
    await guestPage.addInitScript(() => {
      Object.defineProperty(navigator, "share", { configurable: true, value: async ({url}) => { window.__bioSharedURL = url; } });
      Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async (url) => { window.__bioCopiedURL = url; } } });
    });
    for (const width of [320, 390, 1440]) {
      await guestPage.setViewportSize({ width, height: 844 });
      const response = await guestPage.goto(baseURL + "/links?utm_source=instagram");
      assert.equal(response.status(), 200, "Public bio hub responds without authentication");
      const heading = guestPage.getByRole("heading", { name: /know who you’re signing with/i });
      await heading.waitFor({ state: "visible" });
      await guestPage.evaluate(() => document.fonts.ready);
      const layout = await heading.evaluate(el => {
        const primary = getComputedStyle(el).fontFamily.split(",")[0].trim().replace(/^["']|["']$/g, "");
        const loaded = [...document.fonts].some(face => face.family.replace(/^["']|["']$/g, "") === primary && face.status === "loaded");
        return { loaded, fits: document.documentElement.scrollWidth <= window.innerWidth + 2 };
      });
      assert.ok(layout.loaded, "Custom display face loaded, not a fallback");
      assert.ok(layout.fits, "Bio hub fits viewport");
      const quick = guestPage.getByRole("navigation", { name: "Quick navigation" });
      assert.equal(await quick.getByRole("link").count(), 5);
      assert.equal(await guestPage.locator("nav.bottom-nav").count(), 0);
      const bioDirectory = guestPage.locator("main details").filter({ has: guestPage.locator("summary", { hasText: "Basketball directories" }) });
      assert.equal(await bioDirectory.getAttribute("open"), null, "Secondary directory links start collapsed");
      await bioDirectory.locator("summary").click();
      await bioDirectory.getByRole("link", { name: /men’s teams/i, exact: false }).first().waitFor({ state: "visible" });
      await bioDirectory.locator("summary").click();
      const cta = guestPage.getByRole("link", { name: /create your account/i });
      assert.equal(await cta.getAttribute("href"), "/signup?utm_source=instagram&utm_medium=link_in_bio&utm_campaign=hoopcheck_links");
      assert.ok((await cta.boundingBox()).height >= 44, "Signup touch target");
      await guestPage.getByRole("button", { name: "Share HoopCheck links" }).click();
      await guestPage.waitForFunction(url => window.__bioSharedURL === url, baseURL + "/links", { timeout: 15000 });
      await guestPage.evaluate(() => { Object.defineProperty(navigator, "share", { configurable: true, value: undefined }); });
      await guestPage.getByRole("button", { name: "Share HoopCheck links" }).click();
      await guestPage.waitForFunction(url => window.__bioCopiedURL === url, baseURL + "/links", { timeout: 15000 });
      await guestPage.getByText("Link copied.", { exact: true }).waitFor();
      await guestPage.screenshot({ path: `${artifactsDir}/routes/bio-hub-${theme}-${width}.png`, fullPage: true, animations: "disabled" });
    }
    // Restore the next existing responsive test's theme/viewport setup.
    for (const width of [320, 375, 390, 740, 768, 1024, 1280, 1440]) {
      await guestPage.setViewportSize({ width, height: 844 });
      await guestPage.goto(baseURL + "/");
      const resolvedTheme = theme === "system" ? "dark" : theme;
      await guestPage.locator(`html.theme-${resolvedTheme}`).waitFor({ state: "attached" });
      // Theme class alone does not prove the guest home has hydrated. Wait for
      // actual public content; an auth redirect or missing content still fails.
      await guestPage.locator(".hc-ia-public-home .hc-home-cta:visible").first().waitFor({ state: "visible", timeout: 15000 });
      await guestPage.locator(".hc-ia-public-home .hc-ia-section-heading h2:visible").first().waitFor({ state: "visible", timeout: 15000 });
      await guestPage.evaluate(() => document.fonts.ready);
      const contrast = await guestPage.evaluate(() => {
        const colors = globalThis.__hoopcheckThemeColorMath;
        const selectors = [
          ".hc-ia-public-home .hc-home-cta",
          ".hc-ia-public-home .hc-ia-section-heading h2",
          ".site-footer .footer-links :is(a, strong, .muted)",
          ".site-footer .footer-bottom > span",
        ];
        return Array.from(document.querySelectorAll(selectors.join(", ")))
          .filter(node => node.checkVisibility())
          .map(node => {
            const style = getComputedStyle(node);
            const foreground = colors.parse(style.webkitTextFillColor) ?? colors.parse(style.color);
            return { text: node.textContent.trim(), ratio: colors.contrast(foreground, colors.background(node)) };
          });
      });
      assert.ok(contrast.length >= 2, `Guest ${theme} at ${width}px: home contrast checks did not run`);
      assert.deepEqual(contrast.filter(item => item.ratio < 4.5), [],
        `Guest ${theme} at ${width}px: home action, heading and footer contrast must be at least 4.5:1`);
      const header = guestPage.locator("header.site-header-global");
      const brand = header.locator(".site-header-brand");
      const drawer = header.locator(".hc-mobile-menu-disclosure");
      const menuToggle = drawer.locator("summary[aria-controls=hoopcheck-primary-navigation]");
      const topNav = header.locator("nav#hoopcheck-primary-navigation");
      if (width < 768) {
        const headerBox = await header.boundingBox();
        assert.ok(headerBox.y >= 0 && headerBox.y <= 16, `Guest ${theme} at ${width}px: unexpected top gap ${headerBox.y}px`);
        const menuColors = await menuToggle.evaluate(button => ({
          icon: getComputedStyle(button.querySelector("span")).backgroundColor,
          expected: getComputedStyle(button).color,
        }));
        assert.equal(menuColors.icon, menuColors.expected, `Guest ${theme} at ${width}px: menu icon must match header foreground`);
        assert.ok((await menuToggle.getAttribute("aria-label"))?.trim(), "Drawer summary has an accessible name");
        assert.equal(await topNav.isVisible(), false, "Collapsed drawer keeps navigation hidden");
        await menuToggle.click();
        await drawer.and(header.locator("[open]")).waitFor();
        await topNav.locator("a[href='/directory']:visible").waitFor();
        const directoryGroup = topNav.locator(".hc-header-mobile-group").filter({ has: guestPage.locator("a[href='/teams']") });
        await directoryGroup.locator("summary").click();
        await directoryGroup.locator("a[href='/teams']:visible").waitFor();
        await menuToggle.click();
        assert.equal(await drawer.getAttribute("open"), null);
        assert.equal(await topNav.isVisible(), false);
        // Chromium's mobile emulator has no physical notch. Set the same CSS
        // inset token as a notched device and check both normal and sticky flow.
        const safeArea = await guestPage.addStyleTag({ content: ":root { --hc-safe-area-top: 44px; }" });
        await guestPage.evaluate(() => window.scrollTo({ top: 350, behavior: "instant" }));
        const stickyHeader = await header.boundingBox();
        assert.ok(stickyHeader.y >= 44, `Guest ${theme} at ${width}px: sticky header entered the status-bar inset (${stickyHeader.y}px)`);
        await safeArea.evaluate(node => node.remove());
        await guestPage.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      } else {
        const brandBox = await brand.boundingBox();
        const linksBox = await header.locator(".hc-header-desktop-links").boundingBox();
        const actionsBox = await header.locator(".hc-header-actions").boundingBox();
        assert.ok(brandBox.x + brandBox.width <= linksBox.x && linksBox.x + linksBox.width <= actionsBox.x,
          `Guest ${theme} at ${width}px: desktop navigation overlaps ${JSON.stringify({ brandBox, linksBox, actionsBox })}`);
        await header.locator(".hc-header-more > summary").click();
        await topNav.locator("a[href='/teams']:visible").waitFor();
        await header.locator(".hc-header-more > summary").click();
      }
      const headerColors = await header.evaluate(element => ({
        foreground: getComputedStyle(element.querySelector(".hc-logo__official-wordmark") ?? element.querySelector(".hc-logo__wordmark")).color,
        expected: getComputedStyle(element).color,
      }));
      assert.equal(headerColors.foreground, headerColors.expected, `Guest ${theme} at ${width}px: logo must match header foreground`);
      const input = guestPage.locator("main .hc-searchbar__input:visible");
      await input.fill("Basketball");
      const readColors = () => input.evaluate((element) => {
        const style = getComputedStyle(element);
        const tokenColor = (token) => {
          const sample = document.createElement("span");
          sample.style.setProperty("color", `var(${token})`, "important");
          element.parentElement.append(sample);
          const color = getComputedStyle(sample).color;
          sample.remove();
          return color;
        };
        return {
          text: style.webkitTextFillColor,
          placeholder: getComputedStyle(element, "::placeholder").webkitTextFillColor,
          expectedText: tokenColor("--hc-input-fg"),
          expectedPlaceholder: tokenColor("--hc-foreground-muted"),
        };
      });
      // System mode can transition from the server-rendered theme during hydration.
      const deadline = Date.now() + 2000;
      let colors = await readColors();
      while ((colors.text !== colors.expectedText || colors.placeholder !== colors.expectedPlaceholder) && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 50));
        colors = await readColors();
      }
      assert.equal(colors.text, colors.expectedText, `Guest ${theme} home at ${width}px: typed search text must follow the input theme`);
      assert.equal(colors.placeholder, colors.expectedPlaceholder, `Guest ${theme} home at ${width}px: search placeholder must follow the muted theme`);
      // Capture the actual anonymous welcome screen, not the signed-in root fixture.
      if (testLanguage === "en" && theme !== "system" && [320, 390, 1280].includes(width)) {
        await input.fill("");
        await input.blur();
        const main = guestPage.locator("main.hc-ia-public-home");
        await main.waitFor({ state: "visible" });
        assert.equal(new URL(guestPage.url()).pathname, "/", "Welcome must remain anonymous");
        const hero = main.locator(width < 1024 ? ".hc-ia-welcome" : ".hc-d3-hero__copy");
        const signup = hero.locator('a[href="/signup"]');
        const signin = hero.locator('a[href="/login"]');
        const search = main.locator(".hc-searchbar:visible");
        const submit = search.locator('button[type="submit"]');
        for (const control of [signup, signin, submit]) {
          const bounds = await control.boundingBox();
          assert.ok(bounds && bounds.height >= 44 && bounds.width >= 44, "Welcome action must have an accessible touch target");
        }
        const links = main.locator(width < 1024 ? ".hc-public-quick-links" : ".hc-d3-desktop-only");
        if (!gameSchedulePublished) assert.equal(await links.locator('a[href="/live-games"]').count(), 0);
        for (const href of gameSchedulePublished ? ["/live-games", "/pre-sign"] : ["/pre-sign"]) {
          await links.locator('a[href="' + href + '"]').filter({ visible: true }).first().waitFor({ state: "visible" });
        }
        for (const element of [hero, search, signup, signin]) {
          assert.ok(await element.evaluate(node => {
            const box = node.getBoundingClientRect();
            return box.left >= -2 && box.right <= document.documentElement.clientWidth + 2;
          }), `Guest ${theme} ${width}px: welcome control extends beyond viewport`);
        }
        await guestPage.screenshot({ path: `${artifactsDir}/routes/public-welcome-${theme}-${width}.png`, fullPage: true, animations: "disabled" });
      }
    }
    if (theme === "system") {
      await guestPage.locator("html.theme-dark").waitFor({ state: "attached", timeout: 10000 });
      await guestPage.emulateMedia({ colorScheme: "light" });
      await guestPage.locator("html.theme-light").waitFor({ state: "attached", timeout: 10000 });
    }
    await guestContext.close();
  }
  if (!args.length) console.log("GUEST_MOBILE_NAV=PASS; routes=login,signup,search; themes=light,dark,system");

  for (const theme of sweepFilter ? [] : ["dark", "light"]) {
    for (const routeName of dashboardOnly ? ["dashboard"] : ["dashboard", "feed", "admin"]) {
      const context = await browser.newContext({
        // Fixture routes must reach Playwright rather than a service worker.
        serviceWorkers: "block",
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 1,
        isMobile: true,
        hasTouch: true,
      });
      await context.addInitScript({ content: `globalThis.__hoopcheckThemeColorMath = (${makeThemeColorMath.toString()})();` });
      const page = await context.newPage();
      const encodedSession = "base64-" + btoa(unescape(encodeURIComponent(JSON.stringify(session))))
        .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
      await context.addCookies([
        { name: "hoopcheck-theme", value: theme, url: baseURL },
        { name: "sb-ci-auth-token", value: encodedSession, url: baseURL },
      ]);
      await page.addInitScript(({ themePreference, authSession, language }) => {
        localStorage.setItem("hoopcheck-theme", themePreference);
        localStorage.setItem("hoopcheck-language", language);
        localStorage.setItem("sb-ci-auth-token", JSON.stringify(authSession));
      }, { themePreference: theme, authSession: session, language: testLanguage });

      let signedMembershipRequests = 0;
      await page.route("**/api/membership", async (route) => {
        const request = route.request();
        const authorized = request.method() === "GET" && request.headers().authorization === `Bearer ${session.access_token}`;
        if (!authorized) {
          await route.fulfill({ status: 401, contentType: "application/json", headers: { "cache-control": "no-store" }, body: JSON.stringify({ error: "Unauthorized" }) });
          return;
        }
        signedMembershipRequests++;
        await route.fulfill({ status: 200, contentType: "application/json", headers: { "cache-control": "no-store" }, body: JSON.stringify({ owner: userId, subscription: effectiveSubscription }) });
      });
      await page.route("https://ci.invalid/**", async (route) => {
        const request = route.request();
        const url = new URL(request.url());
        const single = request.headers()["accept"]?.includes("vnd.pgrst.object");
        const cors = {
          "access-control-allow-origin": baseURL,
          "access-control-allow-credentials": "true",
          "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
          "access-control-allow-headers": "authorization,apikey,content-type,prefer,accept,range,x-client-info",
        "cache-control": "no-store",
        };
        if (request.method() === "OPTIONS") {
          await route.fulfill({ status: 204, headers: cors, body: "" });
          return;
        }
        let data = [];
        if (url.pathname === "/auth/v1/user") data = user;
      else if (url.pathname.endsWith("/rpc/get_own_profile")) {
        assert.equal(request.method(),"POST");assert.equal(request.headers().authorization,`Bearer ${session.access_token}`);
        assert.deepEqual(request.postDataJSON()||{},{});
        data={...profile,id:userId,preferred_language:testLanguage};
      }
      else if (url.pathname.endsWith("/rpc/get_own_reviews_page")) {
        assert.equal(request.method(),"POST");assert.equal(request.headers().authorization,`Bearer ${session.access_token}`);
        assert.deepEqual(request.postDataJSON(),{p_expected_owner:userId,p_after:null});data={owner_id:userId,rows:[]};
      }
      else if (url.pathname.endsWith("/rpc/has_own_review")) {
        assert.equal(request.method(),"POST");assert.equal(request.headers().authorization,`Bearer ${session.access_token}`);
        assert.equal(request.postDataJSON().p_expected_owner,userId);data=false;
      }
        else if (url.pathname.includes("/rest/v1/profiles")) data = profile;
        else if (url.pathname.includes("/rest/v1/subscriptions")) data = subscription;
        else if (url.pathname.includes("/rest/v1/rpc/is_current_user_admin_or_moderator")) data = true;
        else if (url.pathname.includes("/rest/v1/rpc/get_current_user_admin_role")) data = "admin";
        else if (url.pathname.includes("/rest/v1/feed_posting_activity")) data = [];
        else if (url.pathname.includes("/rest/v1/player_contact_requests")) data = [];
        else if (url.pathname.includes("/rest/v1/follow_relationships")) data = [];
        else if (url.pathname.includes("/rest/v1/feed_posts")) data = [];
        else if (url.pathname.includes("/rest/v1/feed_post_comments")) data = [];
        else if (url.pathname.includes("/rest/v1/feed_post_checks")) data = [];
        else if (url.pathname.includes("/rest/v1/reviews")) data = [];
        else if (url.pathname.includes("/rest/v1/womens_teams")) {
        const idFilter = url.searchParams.get("id") || "";
        data = idFilter.startsWith("eq.") ? (single ? teamFixture : [teamFixture]) : [teamFixture];
      }
      else if (url.pathname.includes("/rest/v1/teams")) { const requestedId = (url.searchParams.get("id") || "").replace(/^eq\./, ""); data = requestedId ? [requestedId === fallbackTeamFixture.id ? fallbackTeamFixture : teamFixture] : [teamFixture, fallbackTeamFixture]; }
        else if (url.pathname.includes("/rest/v1/coaches")) data = [coachFixture];
        else if (url.pathname.includes("/rest/v1/leagues")) data = [leagueFixture];
        await route.fulfill({
          status: 200,
          contentType: "application/json",
          headers: cors,
          body: JSON.stringify(data),
        });
      });

      const path = routeName === "dashboard" ? "/dashboard" : routeName === "feed" ? "/feed" : "/admin/directory";
      await page.goto(baseURL + path, { waitUntil: "domcontentloaded", timeout: 30000 });
      console.log("THEME_BROWSER_PAGE", JSON.stringify({ routeName, theme, url: page.url(), title: await page.title(), body: (await page.locator("body").innerText().catch(() => "")).slice(0, 240) }));
      const wrapperSelector = routeName === "dashboard" ? "main.hc-home3" : routeName === "feed" ? "main.hc-feed-page" : "main.admin-directory-shell";
      try {
        await page.locator(wrapperSelector).filter({ visible: true }).first().waitFor({ state: "visible", timeout: 30000 });
      } catch (error) {
        const diagnostics = await page.evaluate((selector) => {
          const node = document.querySelector(selector);
          const style = node ? getComputedStyle(node) : null;
          return { path: location.pathname, visibleNode: Boolean(node), display: style?.display, visibility: style?.visibility, opacity: style?.opacity, bodyText: document.body.innerText.slice(0, 700) };
        }, wrapperSelector);
        console.error("THEME_ROUTE_VISIBILITY_FAILURE", JSON.stringify({ routeName, theme, diagnostics }));
        await page.screenshot({ path: `${artifactsDir}/routes/visibility-${routeName}-${theme}.png`, fullPage: true }).catch(() => {});
        throw error;
      }
      if (routeName === "feed") {
        await page.locator(".hc-feed-slim-composer").waitFor({ state: "visible", timeout: 30000 });
        assert.ok(signedMembershipRequests > 0, "HoopFeed paid surface must be unlocked by owner-bound provider-aware membership API proof");
        await page.locator(".hf5-type-chip").first().waitFor({ state: "visible", timeout: 30000 });
      }

      // Auth/profile hydration can redirect /dashboard after its loading shell first
      // appears. Wait for that navigation to settle before reading computed styles.
      await page.waitForLoadState("domcontentloaded").catch(() => {});
      // Give client-side auth redirects a brief chance to complete after the
      // dashboard's initial loading shell becomes visible.
      await page.waitForTimeout(750);
      await page.locator(wrapperSelector).filter({ visible: true }).first().waitFor({ state: "visible", timeout: 30000 });
      if (routeName === "dashboard") {
        await page.locator(".hc25-identity").waitFor({ state: "visible", timeout: 30000 });
        await page.locator(".hc25-search").first().waitFor({ state: "visible", timeout: 30000 });
      }

      if (routeName === "dashboard") {
        const court = page.locator(".hc-home3 section.hc-my-court");
        await court.waitFor({ state: "visible", timeout: 30000 });
        await court.locator(".hc25-section-title > button").click();
        const courtLayout = await page.evaluate(() => {
          const panel = document.querySelector("main.hc-home3 section.hc-my-court");
          const editor = panel.querySelector(".hc-court-editor");
          const radio = editor.querySelector('input[type="radio"]');
          const checkbox = editor.querySelector('input[type="checkbox"]');
          const nextSection = panel.nextElementSibling;
          const panelRect = panel.getBoundingClientRect();
          const editorRect = editor.getBoundingClientRect();
          const style = getComputedStyle(panel);
          return {
            aspectRatio: style.aspectRatio,
            transform: style.transform,
            panelBottom: panelRect.bottom,
            panelLeft: panelRect.left,
            panelRight: panelRect.right,
            editorBottom: editorRect.bottom,
            editorLeft: editorRect.left,
            editorRight: editorRect.right,
            editorHeight: editorRect.height,
            featuredWidth: editor.querySelector("select").getBoundingClientRect().width,
            nextTop: nextSection?.getBoundingClientRect().top ?? Infinity,
            radioWidth: radio.getBoundingClientRect().width,
            checkboxWidth: checkbox.getBoundingClientRect().width,
            scrollWidth: document.documentElement.scrollWidth,
            viewportWidth: document.documentElement.clientWidth,
          };
        });
        assert.equal(courtLayout.transform, "none", "My Court must not inherit rotated illustration styling");
        assert.equal(courtLayout.aspectRatio, "auto", "My Court must grow with editor contents");
        assert.ok(courtLayout.editorLeft >= courtLayout.panelLeft - 2 &&
          courtLayout.editorRight <= courtLayout.panelRight + 2 && courtLayout.editorHeight > 0 &&
          courtLayout.featuredWidth <= courtLayout.panelRight - courtLayout.panelLeft + 2,
          `My Court options and dropdown must fit inside the card: ${JSON.stringify(courtLayout)}`);
        assert.ok(courtLayout.editorBottom <= courtLayout.panelBottom + 2,
          `My Court editor must remain inside its parent: ${JSON.stringify(courtLayout)}`);
        assert.ok(courtLayout.panelBottom <= courtLayout.nextTop + 2,
          `My Court must not overlap the following dashboard section: ${JSON.stringify(courtLayout)}`);
        assert.ok(courtLayout.radioWidth <= 24 && courtLayout.checkboxWidth <= 24,
          `My Court radio and checkbox must remain compact: ${JSON.stringify(courtLayout)}`);
        assert.ok(courtLayout.scrollWidth <= courtLayout.viewportWidth + 2,
          `My Court must not create horizontal scrolling: ${JSON.stringify(courtLayout)}`);
        await page.screenshot({ path: `${artifactsDir}/routes/dashboard-court-editor-${theme}.png`, fullPage: true, animations: "disabled" });
        await court.locator(".hc25-section-title > button").click();
      }

      const computed = await page.evaluate(({ wrapperSelector, routeName }) => {
        const color = (selector) => {
          const element = document.querySelector(selector);
          return element ? getComputedStyle(element).backgroundColor : null;
        };
        const probe = document.createElement("span");
        probe.style.backgroundColor = "var(--surface)";
        document.body.append(probe);
        const glassSurface = getComputedStyle(probe).backgroundColor;
        probe.remove();
        return {
          themeClass: document.documentElement.classList.contains("theme-dark") ? "dark" :
            document.documentElement.classList.contains("theme-light") ? "light" : "missing",
          body: color("body"),
          glassSurface,
          pageWrapper: color(wrapperSelector),
          composer: routeName === "feed" ? color(".hc-feed-slim-composer") : null,
          discoveryHeading: routeName === "feed" ? (() => { const logo = document.querySelector(".hc-header-feed-artwork"); return logo && logo.getBoundingClientRect().width > 0 && getComputedStyle(logo).visibility === "visible" ? "visible" : null; })() : null,
          composerBorder: routeName === "feed" ? getComputedStyle(document.querySelector(".hc-feed-slim-composer")).borderTopWidth : null,
          filterChip: routeName === "feed" ? color(".hf5-type-chip:not(.is-active)") : null,
          dashboardHeroHeadline: routeName === "dashboard" ? (() => { const element = document.querySelector("main.hc-home3 .hc25-identity-copy h1"); return element ? getComputedStyle(element).color : null; })() : null,
          homePairs: routeName === "dashboard" ? [".hc25-identity", ".hc-home3-section", ".hc25-search"].map((selector) => {
            const element = document.querySelector(selector);
            if (!element) return { selector, missing: true };
            const style = getComputedStyle(element);
            const title = element.querySelector("strong, h2, span");
            return { selector, background: style.backgroundColor, color: style.color, title: title && getComputedStyle(title).color };
          }) : [],
          whiteSurfaceOffenders: Array.from(document.querySelectorAll("main *, .global-back-button"))
            .filter((element) => {
              const style = getComputedStyle(element);
              const rect = element.getBoundingClientRect();
              return style.backgroundColor === "rgb(255, 255, 255)" && rect.width > 16 && rect.height > 12 &&
                style.display !== "none" && style.visibility !== "hidden";
            })
            .slice(0, 30)
            .map((element) => ({
              tag: element.tagName.toLowerCase(),
              className: typeof element.className === "string" ? element.className : "",
              text: (element.textContent || "").trim().slice(0, 40),
            })),
        };
      }, { wrapperSelector, routeName });

      assert.equal(computed.themeClass, theme, `${routeName}: expected html theme class ${theme}, got ${computed.themeClass}`);
      const expectedPage = theme === "dark" ? "rgb(10, 10, 10)" : "rgb(244, 244, 241)";
      const expectedChip = theme === "dark" ? "rgb(23, 23, 23)" : "rgb(255, 255, 255)";
      assert.equal(computed.body, expectedPage, `${routeName}/${theme}: body background mismatch`);
      assert.equal(computed.pageWrapper, expectedPage, `${routeName}/${theme}: page wrapper background mismatch`);
      if (routeName === "dashboard") {
        assert.ok(computed.dashboardHeroHeadline && (() => { const channel = (color) => color.match(/\d+/g).slice(0, 3).map(Number).map(value => value / 255).map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4); const luminance = (color) => channel(color).reduce((sum, value, index) => sum + value * [0.2126, 0.7152, 0.0722][index], 0); const a = luminance(computed.dashboardHeroHeadline); const b = luminance(computed.body); return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) >= 4.5; })(), `dashboard/${theme}: greeting headline contrast must be >= 4.5:1 against page background, got ${computed.dashboardHeroHeadline}`);
        assert.ok(computed.homePairs.some(pair => !pair.missing && pair.title), `dashboard/${theme}: dashboard greeting and search must render`);
        for (const pair of computed.homePairs.filter(pair => !pair.missing && pair.title)) {
          assert.ok(pair.background && pair.color && pair.title, `dashboard/${theme}: visible section styles must resolve: ${JSON.stringify(pair)}`);
        }
      }
      if (routeName === "feed") {
        assert.ok(computed.composer !== null, `feed/${theme}: composer renders`);
        const artwork = page.locator(".hc-header-feed-artwork");
        await page.waitForFunction(() => document.querySelector(".hc-header-feed-artwork use")?.getBBox().width > 0, null, { timeout: 15000 });
        assert.equal(await artwork.evaluate(node => getComputedStyle(node).color),
          await page.locator("header.site-header-global").evaluate(node => getComputedStyle(node).color),
          `feed/${theme}: wordmark artwork must use the paired header foreground`);
        assert.ok(computed.discoveryHeading && computed.discoveryHeading !== "rgba(0, 0, 0, 0)", `feed/${theme}: community heading has a computed color`);
        assert.ok(computed.composerBorder !== null, `feed/${theme}: composer border style computed`);
        assert.equal(computed.filterChip, expectedChip, `feed/${theme}: type chip background mismatch`);
      }
      if (theme === "dark") {
        assert.equal(
          computed.whiteSurfaceOffenders.length,
          0,
          `${routeName}/dark: remaining fixed white surfaces: ${JSON.stringify(computed.whiteSurfaceOffenders)}`,
        );
      }

      // UI-FINAL: detect horizontal overflow without masking it with body overflow-x: clip.
      // The widest visible element matters even when the document reports no scroll width.
      const overflow = await page.evaluate(() => {
        const viewport = document.documentElement.clientWidth;
        return Array.from(document.querySelectorAll("main *, header.site-header-global *, nav *"))
          .filter(element => {
            const style = getComputedStyle(element);
            if (style.display === "none" || style.visibility === "hidden" || style.position === "fixed") return false;
            // Children of an intentional horizontal scroll rail may extend past the
            // viewport without causing page overflow. Only ignore them when an
            // actual scroll container clips their horizontal overflow.
            let ancestor = element.parentElement;
            while (ancestor && ancestor !== document.body) {
              const ancestorStyle = getComputedStyle(ancestor);
              if (["auto", "scroll"].includes(ancestorStyle.overflowX)) {
                const bounds = ancestor.getBoundingClientRect();
                if (bounds.left >= -2 && bounds.right <= viewport + 2 && ancestor.clientWidth > 0) return false;
              }
              ancestor = ancestor.parentElement;
            }
            const rect = element.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && (rect.left < -2 || rect.right > viewport + 2);
          })
          .slice(0, 15)
          .map(element => ({ tag: element.tagName.toLowerCase(), className: typeof element.className === "string" ? element.className.slice(0, 100) : "", rect: { left: Math.round(element.getBoundingClientRect().left), right: Math.round(element.getBoundingClientRect().right) } }));
      });
      assert.equal(overflow.length, 0, `${routeName}/${theme}: visible horizontal overflow: ${JSON.stringify(overflow)}`);

      results.push({ route: path, theme, computed });
      await page.screenshot({
        path: `${artifactsDir}/${routeName}-${theme}-${testLanguage}-mobile.png`,
        fullPage: true,
        animations: "disabled",
      });
      await context.close();
    }
  }

  const mainRoutes = [
    "/", "/dashboard", "/feed", "/account", "/settings", "/profile", "/search", "/search?q=Baku",
    "/teams", "/teams/b79a5635-4531-4cc9-981d-103f9b61b9c2", "/teams/a2f9b1c4-92a3-4c89-bdd4-1d8e57a7c8f0", "/womens/" + teamFixture.id, "/admin/team-logos", "/coaches", "/coaches/11111111-1111-4111-8111-111111111111", "/leagues", "/players", "/womens", "/directory",
    "/reviews", "/membership", "/notifications", "/support", "/verification",
    "/privacy-center", "/privacy", "/terms", "/community-guidelines", "/login",
    "/signup", "/onboarding", "/fan-live", "/fan-feed", "/team-hub",
    "/team-hub/groups/" + teamFixture.id, "/live-games", "/theme-card-audit", "/partners", "/copyright",
  ];
  if (requestedRoutes?.some(route => !mainRoutes.includes(route))) throw new Error("Unknown theme route in THEME_TEST_ROUTES");
  const themeComponentInventory = gameSchedulePublished ? [
    { route: "/live-games", selector: ".hc-remodel-game-banner", surface: "Game Schedule heading and link contrast" },
    { route: "/live-games", selector: ".hc-live-no-games", surface: "Verified empty or filtered schedule state" },
    { route: "/live-games", selector: ".hc-live-section-heading", surface: "Schedule status and league disclosure" },
    { route: "/live-games", selector: ".hc-live-hub-filters", surface: "Schedule filters and search" },
    { route: "/live-games", selector: ".hc-live-hub-card", surface: "Populated fixture card" },
    { route: "/live-games", selector: ".hc-live-card__side", surface: "Fixture participants and team logos" },
    { route: "/live-games", selector: ".hc-live-join", surface: "Eligible game chat entry" },
    { route: "/live-games", selector: ".hc-live-card__meta", surface: "Local tip-off time" },
  ] : [];
  const routeSweepResults = [];
  for (const theme of dashboardOnly ? [] : sweepFilter?.[1] ? [sweepFilter[1]] : ["dark", "light"]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, serviceWorkers: "block" });
    const encodedSession = "base64-" + btoa(unescape(encodeURIComponent(JSON.stringify(session))))
      .replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
    await context.addCookies([
      { name: "hoopcheck-theme", value: theme, url: baseURL },
      { name: "sb-ci-auth-token", value: encodedSession, url: baseURL },
    ]);
    await context.addInitScript({ content: `globalThis.__hoopcheckThemeColorMath = (${makeThemeColorMath.toString()})();` });
    const page = await context.newPage();
    let activeRoutePath = "";
    let persistedLanguage = testLanguage;
    let moderatorViewingGroup = false;
    let liveGameFixtureMode = "empty";
    const scheduleRequests = [];
    const fixtureNow = Date.now();
    const liveGameFixtures = [
      {
        id: "33333333-3333-4333-8333-333333333331", team_id: teamFixture.id, opponent_team_id: fallbackTeamFixture.id,
        opponent_name: fallbackTeamFixture.name, status: "live", home_score: 52, away_score: 48,
        started_at: new Date(fixtureNow - 20 * 60_000).toISOString(), ends_at: new Date(fixtureNow + 35 * 60_000).toISOString(),
        scheduled_at: new Date(fixtureNow - 20 * 60_000).toISOString(), league_id: leagueFixture.id,
        league_name: "QA League", country: "Azerbaijan", period_label: "Q3",
      },
      {
        id: "33333333-3333-4333-8333-333333333332", team_id: teamFixture.id, opponent_team_id: fallbackTeamFixture.id,
        opponent_name: fallbackTeamFixture.name, status: "scheduled", home_score: null, away_score: null,
        started_at: null, ends_at: null, scheduled_at: new Date(fixtureNow + 2 * 60 * 60_000).toISOString(),
        league_id: leagueFixture.id, league_name: "QA League", country: "Azerbaijan", period_label: null,
      },
      {
        id: "33333333-3333-4333-8333-333333333333", team_id: teamFixture.id, opponent_team_id: fallbackTeamFixture.id,
        opponent_name: fallbackTeamFixture.name, status: "final", home_score: 80, away_score: 74,
        started_at: new Date(fixtureNow - 2 * 60 * 60_000).toISOString(), ends_at: new Date(fixtureNow - 60 * 60_000).toISOString(),
        scheduled_at: new Date(fixtureNow - 2 * 60 * 60_000).toISOString(), league_id: leagueFixture.id,
        league_name: "QA League", country: "Azerbaijan", period_label: null,
      },
      {
        id: "33333333-3333-4333-8333-333333333334", team_id: teamFixture.id, opponent_team_id: fallbackTeamFixture.id,
        opponent_name: "Opponent before confirmed tip-off", status: "scheduled", home_score: null, away_score: null,
        started_at: null, ends_at: null, scheduled_at: null, league_id: leagueFixture.id,
        league_name: "QA League", country: "Azerbaijan", period_label: null,
      },
    ];
    await page.addInitScript(({ themePreference, authSession, language }) => {
      localStorage.setItem("hoopcheck-theme", themePreference);
      localStorage.setItem("hoopcheck-language", language);
      document.documentElement.style.setProperty("--hc-safe-area-top", "47px");
      document.documentElement.style.setProperty("--hc-safe-area-bottom", "34px");
      localStorage.setItem("sb-ci-auth-token", JSON.stringify(authSession));
    }, { themePreference: theme, authSession: session, language: testLanguage });
    // The route sweep uses a separate browser context from the screenshot tests.
    // Match the production owner-bound provider-aware membership API contract.
    // Deny missing/foreign bearer tokens instead of unlocking anonymous clients.
    let signedSweepMembershipRequests = 0;
    await page.route("**/api/membership", async (route) => {
      const request = route.request();
      const authorized = request.method() === "GET" && request.headers().authorization === `Bearer ${session.access_token}`;
      if (!authorized) {
        await route.fulfill({ status: 401, contentType: "application/json", headers: { "cache-control": "no-store" }, body: JSON.stringify({ error: "Unauthorized" }) });
        return;
      }
      signedSweepMembershipRequests++;
      await route.fulfill({ status: 200, contentType: "application/json", headers: { "cache-control": "no-store" }, body: JSON.stringify({ owner: userId, subscription: effectiveSubscription }) });
    });
    await page.route("https://ci.invalid/**", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const cors = {
        "access-control-allow-origin": baseURL,
        "access-control-allow-credentials": "true",
        "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
        "access-control-allow-headers": "authorization,apikey,content-type,prefer,accept,range,x-client-info",
      };
      if (request.method() === "OPTIONS") {
        await route.fulfill({ status: 204, headers: cors, body: "" });
        return;
      }
      let data = [];
      const single = request.headers()["accept"]?.includes("vnd.pgrst.object");
      if (url.pathname === "/auth/v1/user") data = user;
      else if (url.pathname.endsWith("/rpc/get_own_profile")) {
        assert.equal(request.method(),"POST");assert.equal(request.headers().authorization,`Bearer ${session.access_token}`);
        assert.deepEqual(request.postDataJSON()||{},{});
        data={...profile,id:userId,preferred_language:persistedLanguage};
      }
      else if (url.pathname.endsWith("/rpc/get_own_reviews_page")) {
        assert.equal(request.method(),"POST");assert.equal(request.headers().authorization,`Bearer ${session.access_token}`);
        assert.deepEqual(request.postDataJSON(),{p_expected_owner:userId,p_after:null});data={owner_id:userId,rows:[]};
      }
      else if (url.pathname.endsWith("/rpc/has_own_review")) {
        assert.equal(request.method(),"POST");assert.equal(request.headers().authorization,`Bearer ${session.access_token}`);
        assert.equal(request.postDataJSON().p_expected_owner,userId);data=false;
      }
      else if (url.pathname.includes("/rest/v1/profiles")) {
        const fanSurfaceRoute = activeRoutePath === "/fan-feed" || activeRoutePath === "/team-hub" || activeRoutePath.startsWith("/team-hub/groups/") || activeRoutePath.startsWith("/womens/");
        const accountTypeQuery = (url.searchParams.get("select") || "").includes("account_type") && (url.searchParams.get("id") || "").startsWith("eq.");
        const currentProfile = {...profile, preferred_language:persistedLanguage};
        const fanProfile = { ...currentProfile, account_type: "fan", preferred_basketball_side: "mens" };
        if(request.method()==="PATCH" && Object.hasOwn(request.postDataJSON()||{},"preferred_language")){
          assert.equal(request.headers().authorization,`Bearer ${session.access_token}`);
          assert.equal(url.searchParams.get("id"),`eq.${userId}`);
          const update=request.postDataJSON();assert.deepEqual(Object.keys(update),["preferred_language"]);
          assert.ok(["en","es"].includes(update.preferred_language));
          persistedLanguage=update.preferred_language;data=single?{id:userId}:[{id:userId}];
        }else data = accountTypeQuery ? (fanSurfaceRoute ? fanProfile : currentProfile) : single ? currentProfile : [];
      }
      else if (url.pathname.includes("/rest/v1/subscriptions")) {
        const subscriptionQuery = (url.searchParams.get("select") || "").includes("plan") && (url.searchParams.get("user_id") || "").startsWith("eq.");
        data = subscriptionQuery ? subscription : single ? subscription : [];
      }
      else if (url.pathname.includes("/rest/v1/fan_live_games")) {
        if (activeRoutePath === "/live-games") {
          const status = url.searchParams.get("status") || "";
          const start = url.searchParams.getAll("scheduled_at").find(value => value.startsWith("gte."));
          const end = url.searchParams.getAll("scheduled_at").find(value => value.startsWith("lte."));
          scheduleRequests.push({ status, start, end, select: url.searchParams.get("select") || "" });
          const windowStart = Date.parse(start?.slice(4) || "");
          const windowEnd = Date.parse(end?.slice(4) || "");
          const statuses = new Set(status.slice(4,-1).split(","));
          data = liveGameFixtureMode === "populated" ? liveGameFixtures.filter(game => {
            const tipoff = Date.parse(game.scheduled_at);
            return statuses.has(game.status) && tipoff >= windowStart && tipoff <= windowEnd;
          }) : [];
        } else data = [];
      }
      else if (url.pathname.includes("/rest/v1/womens_teams")) {
        const idFilter = url.searchParams.get("id") || "";
        if (idFilter.startsWith("eq.")) data = single ? teamFixture : [teamFixture];
        else if (idFilter.startsWith("in.")) data = [teamFixture];
        else data = [teamFixture];
      }
      else if (url.pathname.includes("/rest/v1/teams")) {
        const idFilter = url.searchParams.get("id") || "";
        if (idFilter.startsWith("eq.")) {
          const id = idFilter.slice(3);
          const row = id === fallbackTeamFixture.id
            ? { ...fallbackTeamFixture, logo_url: "data:image/png;base64,AA==" }
            : teamFixture;
          data = single ? row : [row];
        } else if (idFilter.startsWith("in.")) {
          const ids = idFilter.slice(3).replace(/^\(|\)$/g, "").split(",");
          data = [teamFixture, fallbackTeamFixture].filter(row => ids.includes(row.id));
        } else data = [teamFixture, fallbackTeamFixture];
      }
      else if (url.pathname.includes("/rest/v1/leagues")) data = single ? leagueFixture : [leagueFixture];
      else if (url.pathname.includes("/rest/v1/coaches")) data = single ? coachFixture : [coachFixture];
      else if (url.pathname.includes("/rest/v1/team_league_memberships")) data = [];
      else if (url.pathname.includes("/rest/v1/reviews")) data = [];
      else if (url.pathname.includes("/rest/v1/team_roster_spots")) data = [];
      else if (url.pathname.includes("/rest/v1/follow_relationships")) {
        const isFanTeamFollow = activeRoutePath === "/fan-feed" && url.searchParams.get("target_type") === "eq.team";
        data = isFanTeamFollow ? [{ target_id: teamFixture.id, target_type: "team" }] : single ? null : [];
      }
      else if (url.pathname.includes("/rest/v1/team_fan_groups")) data = single ? { team_id: teamFixture.id, group_name: teamFixture.name + " Fan Group" } : [{ team_id: teamFixture.id, group_name: teamFixture.name + " Fan Group" }];
      else if (url.pathname.includes("/rest/v1/team_fan_group_members")) data = moderatorViewingGroup ? (single ? null : []) : single ? { team_id: teamFixture.id, user_id: userId } : [{ team_id: teamFixture.id, user_id: userId }];
      else if (url.pathname.includes("/rest/v1/team_fan_group_moderators")) data = single ? null : [];
      else if (url.pathname.includes("/rest/v1/rpc/is_team_fan_group_moderator")) data = moderatorViewingGroup;
      else if (url.pathname.includes("/rest/v1/team_fan_group_posts")) data = moderatorViewingGroup ? [{
        id: "a2f9b1c4-92a3-4c89-bdd4-1d8e57a7c8f1",
        team_id: teamFixture.id,
        author_id: userId,
        body: "Post visible to the group moderator",
        image_url: null,
        is_pinned: false,
        created_at: "2026-01-01T00:00:00.000Z",
      }] : [];
      else if (url.pathname.includes("/rest/v1/team_fan_group_comments")) data = [];
      else if (url.pathname.includes("/rest/v1/rpc/get_team_fan_group_summary")) {
        const summary = {
          group_name: teamFixture.name + " Fan Group",
          member_count: 12,
          join_mode: "open",
          is_member: true,
          has_pending_request: false,
        };
        data = single ? summary : [summary];
      }
      else if (url.pathname.includes("/rest/v1/rpc/get_follow_count")) data = 0;
      else if (url.pathname.includes("/rest/v1/rpc/get_review_verification")) data = [];
      else if (url.pathname.includes("/rest/v1/rpc/is_current_user_admin_or_moderator")) data = true;
      else if (url.pathname.includes("/rest/v1/rpc/get_current_user_admin_role")) data = "member";
      await route.fulfill({ status: 200, contentType: "application/json", headers: cors, body: JSON.stringify(data) });
    });

    await page.route("**/api/review-access?*", async route => {
      const { searchParams } = new URL(route.request().url());
      if (searchParams.get("entityType") !== "team") return route.continue();
      await route.fulfill({ json: { tier: "pro", canReadFull: true, canWrite: true, reviews: [] } });
    });

    const openLanguageSettings = async () => {
      await Promise.all([
        page.waitForResponse(response => {
          const url = new URL(response.url());
          return url.hostname === "ci.invalid" && url.pathname === "/rest/v1/user_preferences"
            && response.request().method() === "GET" && response.ok();
        }, { timeout: 20000 }),
        page.goto(baseURL + "/settings", { waitUntil: "domcontentloaded", timeout: 20000 }),
      ]);
    };

    if (testLanguage === "en") {
      await openLanguageSettings();
      await page.locator("main:visible select.language-select:visible").waitFor({ state: "visible", timeout: 30000 });
      const beforeSwitchOrigin = await page.evaluate(() => performance.timeOrigin);
      await page.screenshot({ path: `${artifactsDir}/language-live-${theme}-01-settings-en.png`, fullPage: true, animations: "disabled" });
      await page.locator("main:visible select.language-select:visible").selectOption("es");
      await page.waitForFunction(() => document.documentElement.lang === "es", null, { timeout: 10000 });
      await page.getByRole("heading", { name: "AJUSTES" }).waitFor({ state: "visible", timeout: 10000 });
      await page.screenshot({ path: `${artifactsDir}/language-live-${theme}-02-settings-es.png`, fullPage: true, animations: "disabled" });
      assert.equal(await page.evaluate(() => performance.timeOrigin), beforeSwitchOrigin, "language selection reloaded the document");
      await page.locator("a.site-header-brand").click();
      await page.waitForURL(/\/dashboard$/, { timeout: 15000 });
      await page.getByRole("heading", { name: "Mi cancha" }).waitFor({ state: "visible", timeout: 15000 });
      const courtShortcuts = page.getByRole("navigation", { name: "Acciones rápidas" });
      await courtShortcuts.getByRole("link", { name: "Consultar un equipo" }).waitFor({ state: "visible", timeout: 15000 });
      assert.equal(await courtShortcuts.getByRole("link", { name: "Consultar un equipo" }).getAttribute("href"), "/teams");
      await page.screenshot({ path: `${artifactsDir}/language-live-${theme}-03-dashboard-es.png`, fullPage: true, animations: "disabled" });
      assert.equal(await page.evaluate(() => performance.timeOrigin), beforeSwitchOrigin, "dashboard navigation performed a full document reload");
      await page.locator('a[href="/teams"]:visible').first().click();
      await page.waitForURL(/\/teams$/, { timeout: 15000 });
      await page.locator('a[href="/teams/' + teamFixture.id + '"]').first().click();
      await page.waitForURL(new RegExp("/teams/" + teamFixture.id + "$"), { timeout: 15000 });
      await page.getByRole("tab", { name: "Reviews", exact: true }).click();
      await page.locator("#team-reviews-panel").waitFor({ state: "visible" });
      await page.waitForFunction(() => document.body.innerText.toLocaleUpperCase().includes("AÚN NO HAY RESEÑAS APROBADAS"), null, { timeout: 15000 });
      const translatedTeamText = (await page.locator("body").innerText()).toLocaleUpperCase();
      assert.ok(translatedTeamText.includes("AÚN NO HAY RESEÑAS APROBADAS"), "team page did not retain Spanish after client-side navigation");
      assert.equal(await page.getByRole("tab", { name: /Roster|Tablero de plantilla/i }).count(), 0, "Retired roster tabs must be absent");
      await page.screenshot({ path: `${artifactsDir}/language-live-${theme}-04-team-es.png`, fullPage: true, animations: "disabled" });
      assert.equal(await page.evaluate(() => performance.timeOrigin), beforeSwitchOrigin, "team navigation performed a full document reload");
      console.log("LANGUAGE_LIVE_SWITCH=PASS; reloads=0; screenshots=4");
    }

    // Exercise the real Settings language control before capturing every route.
    await openLanguageSettings();
    const languageSelect = page.locator("main:visible select.language-select:visible");
    await languageSelect.waitFor({ state: "visible", timeout: 10000 });
    if (testLanguage === "en") {
      await languageSelect.selectOption("es");
      await page.waitForFunction(() => document.documentElement.lang === "es", null, { timeout: 10000 });
      await page.locator("main:visible select.language-select:visible").selectOption("en");
    } else {
      await languageSelect.selectOption("es");
    }
    await page.waitForFunction((expected) => document.documentElement.lang === expected, testLanguage, { timeout: 10000 });
    await page.waitForTimeout(150);

    // A signed-in visitor gets the existing role-aware nav, never duplicate guest tabs.
    await page.goto(baseURL + "/links", { waitUntil: "domcontentloaded" });
    await page.getByRole("heading", { name: /know who you’re signing with/i }).waitFor();
    await page.locator("nav.bottom-nav").waitFor({ state: "visible", timeout: 15000 });
    assert.equal(await page.getByRole("navigation", { name: "Quick navigation" }).count(), 0);
    console.log("BIO_HUB_MEMBER_NAV=PASS");

    for (const requestedPath of requestedRoutes ?? mainRoutes) {
      let navigationError = null;
      activeRoutePath = requestedPath;
      try {
        await page.goto(baseURL + requestedPath, { waitUntil: "domcontentloaded", timeout: 20000 });
        if (requestedPath === "/") {
          await page.waitForURL("**/dashboard", { timeout: 15000 });
          await page.locator("main.hc-home3").waitFor({ state: "visible", timeout: 15000 });
        }
        if (requestedPath === "/fan-feed") {
          await page.waitForURL("**/feed", { timeout: 15000 });
          await page.locator("main.hc-feed-page .hc-feed-slim-composer").waitFor({ state: "visible", timeout: 15000 });
        }
        // A route shell can render before its fixture data and controls. Audit
        // the populated page so timing does not hide contrast/copy findings.
        await page.locator("main:visible").waitFor({ state: "visible", timeout: 15000 });
        await page.waitForTimeout(300);
        await page.waitForFunction(() =>
          [...document.querySelectorAll("main")].some(main => main.checkVisibility())
          && [...document.querySelectorAll("main .hc-brand-loader--screen")].every(loader => !loader.checkVisibility()),
          null, { timeout: 15000 });
        if (!gameSchedulePublished && publicSchedulePath(requestedPath)) {
          await page.waitForURL("**/directory", { timeout: 15000 });
          assert.equal(await page.locator("main.hc-live-hub-page").count(), 0);
        }
        if (gameSchedulePublished && requestedPath === "/live-games") {
          await page.locator("main.hc-live-hub-page .hc-live-hub-filters").waitFor({ state: "visible", timeout: 15000 });
        }
        if (requestedPath === "/theme-card-audit") {
          await page.locator("main.hc-card-audit-page .hc-card-audit-preview[data-theme-preview='light']").first().waitFor({ state: "visible", timeout: 15000 });
          await page.locator("main.hc-card-audit-page .hc-card-audit-preview[data-theme-preview='dark']").first().waitFor({ state: "visible", timeout: 15000 });
        }
      } catch (error) {
        navigationError = error instanceof Error ? error.message : String(error);
      }
      if (requestedPath === "/account") {
        // Build 20 replaces the old preferences title with the member identity.
        // Assert the compact header contract rather than a heading that no longer exists.
        await page.waitForFunction(
          (expected) => document.querySelector("main.hc-account-page .hc-account-minimal-header h1")?.textContent?.trim() === expected,
          profile.display_name,
          { timeout: 15000 },
        );
      }
      if (requestedPath === "/search") {
        await page.locator("main:visible").getByRole("combobox").waitFor({ state: "visible", timeout: 15000 });
        await page.locator(".hc-search-browse a[href='/teams']").waitFor({ state: "visible", timeout: 15000 });
      }
      if (requestedPath === "/notifications") {
        const empty = page.locator(".hc-alerts-empty");
        const search = page.locator(".hc-alert-search").getByRole("searchbox");
        const filters = page.locator("nav.hc-alerts-filters");
        const clearLabel = testLanguage === "es" ? "Borrar filtros" : "Clear filters";
        await empty.getByRole("link").waitFor({ state: "visible" });
        await filters.getByRole("button", { name: testLanguage === "es" ? /^Sin leer/ : /^Unread/ }).click();
        await search.fill("no matching alert");
        await empty.getByText(testLanguage === "es" ? "No hay alertas que coincidan" : "No matching alerts").waitFor({ state: "visible" });
        await empty.getByRole("button", { name: clearLabel }).click();
        assert.equal(await search.inputValue(), "");
        assert.equal(await filters.getByRole("button", { name: testLanguage === "es" ? /^Todas/ : /^All/ }).getAttribute("aria-pressed"), "true");
        assert.equal(await empty.getByRole("link").getAttribute("href"), "/teams");
        if(theme==="dark"&&testLanguage==="en"){
          const noticeId="dddddddd-dddd-4ddd-8ddd-dddddddddddd";
          let marked=0;
          const endpoint=url=>url.origin==="https://ci.invalid"&&url.pathname==="/rest/v1/notifications";
          const mock=async route=>{
            const request=route.request(),url=new URL(request.url());
            const headers={"access-control-allow-origin":new URL(page.url()).origin,"access-control-allow-methods":"GET,HEAD,PATCH,OPTIONS","access-control-allow-headers":request.headers()["access-control-request-headers"]||"*","access-control-expose-headers":"content-range"};
            if(request.method()==="OPTIONS")return route.fulfill({status:204,headers});
            assert.equal(url.searchParams.get("user_id"),"eq."+session.user.id);
            assert.equal(request.headers().authorization,"Bearer "+session.access_token);
            if(request.method()==="HEAD")return route.fulfill({status:200,headers:{...headers,"content-range":"*/"+(marked?0:1)}});
            if(request.method()==="PATCH"){
              assert.equal(url.searchParams.get("id"),"eq."+noticeId);
              assert.equal(url.searchParams.get("read_at"),"is.null");
              assert.ok(Number.isFinite(Date.parse(request.postDataJSON().read_at)));
              marked++;
              return route.fulfill({headers,json:[{id:noticeId}]});
            }
            return route.fulfill({headers,json:[{id:noticeId,target_type:"team",target_id:fallbackTeamFixture.id,notification_type:"update",title:"Synthetic alert to open",body:"An update for your followed club.",created_at:new Date().toISOString(),read_at:null}]});
          };
          await page.route(endpoint,mock);
          await page.reload({waitUntil:"domcontentloaded"});
          await page.getByRole("link",{name:/Synthetic alert to open/}).click();
          await page.waitForURL(url=>url.pathname==="/teams/"+fallbackTeamFixture.id);
          assert.equal(marked,1,"opening an unread alert confirms one scoped read receipt");
          await page.unroute(endpoint,mock);
          await page.goto(new URL("/notifications",page.url()).href,{waitUntil:"domcontentloaded"});
          await empty.waitFor({state:"visible"});
        }
      }
      if (requestedPath === "/teams/" + fallbackTeamFixture.id) {
        await page.getByRole("img", { name: fallbackTeamFixture.name + " initials placeholder; official team logo unavailable" }).first().waitFor({ state: "visible" });
      }
      const result = await page.evaluate(({ requestedPath, navigationError }) => {
        const main = Array.from(document.querySelectorAll("main")).find((element) => element.checkVisibility());
        const routeRoot = document.body;
        const color = (element) => element ? getComputedStyle(element).backgroundColor : null;
        const scaffoldTerms = ["KICKER", "TITLE", "Subtitle", "TEAM FIRST", "Fan Only Note", "Composer Placeholder", "EMPTY TITLE", "EMPTY KICKER", "Empty Body", "Lorem", "TODO", "Placeholder"];
        const walker = document.createTreeWalker(routeRoot, NodeFilter.SHOW_TEXT);
        const copy = [];
        while (walker.nextNode()) {
          const node = walker.currentNode;
          if (node.parentElement?.checkVisibility()) copy.push(node.textContent || "");
        }
        // Inspect authored visible text. CSS uppercase must not turn Spanish
        // "Todo" (All) into a false developer TODO placeholder.
        const renderedCopy = copy.join("\n");
        const renderedAttributes = Array.from(routeRoot?.querySelectorAll("*") || []).flatMap((element) =>
          ["placeholder", "aria-label", "title", "alt"].map((name) => element.getAttribute(name) || "")
        ).join("\\n");
        const scaffoldMatches = scaffoldTerms.filter((term) => renderedCopy.includes(term) || renderedAttributes.includes(term));
        return {
          scaffoldMatches,
          requestedPath,
          resolvedPath: location.pathname,
          themeClass: document.documentElement.classList.contains("theme-dark") ? "dark" :
            document.documentElement.classList.contains("theme-light") ? "light" : "missing",
          body: color(document.body),
          pageWrapper: color(main),
          mainClass: main?.className || null,
          safeAreaTop: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hc-safe-area-top")) || 0,
          bodyTopPadding: parseFloat(getComputedStyle(document.body).paddingTop) || 0,
          headerTop: document.querySelector(".site-header-global") ? document.querySelector(".site-header-global").getBoundingClientRect().top : null,
          mainTop: main ? main.getBoundingClientRect().top : null,
          safeAreaBottom: parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hc-safe-area-bottom")) || 0,
          tabBarBottomClearance: document.querySelector(".bottom-nav") ? window.innerHeight - document.querySelector(".bottom-nav").getBoundingClientRect().bottom : null,
          criticalControlContrast: Array.from(document.querySelectorAll(".hc-dashboard-edit-profile,.hc-dashboard-avatar,.player-avatar-fallback,.hc-mobile-menu-toggle,.quick-access-count,.quick-card-count,.count-badge,.hc-count-badge,.hc-mobile-section-count"))
            .filter((element) => element.getClientRects().length)
            .map((element) => {
              const style = getComputedStyle(element);
              const rgb = (value) => { const m=value.match(/rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/); return m ? [Number(m[1]),Number(m[2]),Number(m[3])] : null; };
              const lum = (c) => c.slice(0,3).map(v=>{const x=v/255;return x<=0.04045?x/12.92:((x+0.055)/1.055)**2.4;}).reduce((a,v,i)=>a+v*[0.2126,0.7152,0.0722][i],0);
              const fg=rgb(style.color); let node=element; let bg=null;
              while(node && node!==document.documentElement){const candidate=rgb(getComputedStyle(node).backgroundColor);if(candidate && getComputedStyle(node).backgroundColor!=="rgba(0, 0, 0, 0)"){bg=candidate;break;}node=node.parentElement;}
              if(!fg || !bg)return {selector:typeof element.className==="string"?element.className:element.tagName,ratio:0,color:style.color,background:bg};
              const a=lum(fg),b=lum(bg);return {selector:typeof element.className==="string"?element.className:element.tagName,ratio:(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05),color:style.color,background:bg};
            })
            .filter((item) => item.ratio < 4.5),
          whiteSurfaceOffenders: Array.from(document.querySelectorAll("main *"))
            .filter((element) => {
              const style = getComputedStyle(element);
              const rect = element.getBoundingClientRect();
              const cls = typeof element.className === "string" ? element.className : "";
              if (/(logo|avatar|photo|portrait|image)/i.test(cls) || element.closest(".hc-card-audit-preview")) return false;
              return style.backgroundColor === "rgb(255, 255, 255)" && rect.width > 16 && rect.height > 12 &&
                style.display !== "none" && style.visibility !== "hidden";
            })
            .slice(0, 20)
            .map((element) => ({
              tag: element.tagName.toLowerCase(),
              className: typeof element.className === "string" ? element.className : "",
              text: (element.textContent || "").trim().slice(0, 50),
            })),
          lowContrastText: Array.from(document.querySelectorAll("main *"))
            .filter((element) => {
              if (element.children.length || !(element.textContent || "").trim()) return false;
              const cls = typeof element.className === "string" ? element.className : "";
              if (/(logo|avatar|photo|portrait|image)/i.test(cls) || element.closest("[aria-hidden='true']")) return false;
              const style = getComputedStyle(element);
              if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) < 0.6) return false;
              const colors = globalThis.__hoopcheckThemeColorMath;
              const foreground = colors.parse(style.color);
              if (!foreground) return false;
              const ratio = colors.contrast(foreground, colors.background(element));
              const fontSize=parseFloat(style.fontSize)||14;
              const large=fontSize>=24 || (fontSize>=18 && Number(style.fontWeight)>=700);
              return ratio < (large ? 3 : 4.5);
            })
            .slice(0, 20)
            .map((element) => ({
              tag: element.tagName.toLowerCase(),
              className: typeof element.className === "string" ? element.className : "",
              text: (element.textContent || "").trim().slice(0, 60),
              color: getComputedStyle(element).color,
              background: (() => { let n=element; while(n && n!==document.documentElement){const c=getComputedStyle(n).backgroundColor;if(c!=="rgba(0, 0, 0, 0)")return c;n=n.parentElement;} return getComputedStyle(document.body).backgroundColor; })(),
              ancestry: (() => { const chain=[]; let n=element; for(let i=0;n && i<7;i++,n=n.parentElement){const st=getComputedStyle(n);chain.push({tag:n.tagName.toLowerCase(),className:typeof n.className==="string"?n.className:"",background:st.backgroundColor,backgroundImage:st.backgroundImage.slice(0,130),color:st.color});}return chain; })(),
            })),
          navigationError,
        };
      }, { requestedPath, navigationError });
      const expectedPage = theme === "dark" ? "rgb(10, 10, 10)" : "rgb(244, 244, 241)";
      const errors = [];
      if (requestedPath === "/directory") {
        const directory = page.locator("main.hc-directory-page");
        await directory.locator(".hc-directory-row").first().waitFor({state:"visible"});
        const layout = await directory.evaluate(root => {
          const rows = Array.from(root.querySelectorAll(".hc-directory-row"));
          const list = root.querySelector(".hc-directory-list");
          const labels = rows.map(row => row.querySelector(".hc-directory-copy strong"));
          return { viewport: innerWidth, columns: getComputedStyle(list).gridTemplateColumns.split(/\s+/).length,
            labels: labels.map(label => ({ text:label.textContent, breakWord:getComputedStyle(label).wordBreak,
              overflow:getComputedStyle(label).overflowWrap, clipped:label.scrollWidth>label.clientWidth+1 })),
            overflow:root.scrollWidth>root.clientWidth+2 };
        });
        if(layout.viewport<=480 && (layout.columns!==1||layout.overflow||layout.labels.some(label=>label.clipped||label.breakWord==="break-all"||label.overflow==="anywhere"))) errors.push("directory mobile readable layout: "+JSON.stringify(layout));
      }
      if (requestedPath.startsWith("/womens/")) {
        const switcher=page.locator(".hc-fan-side-switch");
        if(await switcher.count()) {
          assert.equal(await switcher.locator("button").nth(1).getAttribute("aria-pressed"),"true","women's profile must show women's directory selected");
        }
        await page.getByRole("tab", { name: "Fan Group" }).click();
        await page.locator("main.hc-womens-profile-page .hc-team-fan-group-entry").waitFor({ state: "visible", timeout: 15000 });
        const fanGroupEntry = (await page.locator("main.hc-womens-profile-page .hc-team-fan-group-entry").innerText()).trim();
        if (!/fan group/i.test(fanGroupEntry) || !/(?:joined|unido)/i.test(fanGroupEntry)) errors.push("women team profile: Fan Group entry is missing or not joined: " + fanGroupEntry);
      }
      if (requestedPath === "/fan-feed") {
        // HF-5: Fan Feed now redirects into the shared HoopFeed community.
        await page.waitForURL("**/feed", { timeout: 15000 });
        const destination = new URL(page.url()).pathname;
        if (destination !== "/feed") errors.push("fan-feed: legacy route must redirect to unified HoopFeed: " + destination);
      }
      if (requestedPath.startsWith("/team-hub/groups/")) {
        const clubMasthead = page.locator("main.hc-team-fan-group-page .hc-fan-home-court");
        await clubMasthead.waitFor({ state: "visible", timeout: 15000 });
        assert.equal(await clubMasthead.getByRole("heading", { level: 1 }).textContent(), teamFixture.name + " Fan Group");
        const rosterCount = clubMasthead.locator(".hc-fan-home-court__roster");
        await rosterCount.waitFor({ state: "visible", timeout: 15000 });
        const rosterLabel = testLanguage === "es" ? "Miembros" : "Members";
        assert.equal(await rosterCount.textContent(), rosterLabel + ": \u2068" + new Intl.NumberFormat(testLanguage).format(12) + "\u2069", "member count must be localized and match the authoritative summary; recent activity remains held");
        assert.equal(await clubMasthead.locator(".hc-fan-home-court__lines").getAttribute("aria-hidden"), "true");
        await page.locator("main.hc-team-fan-group-page .hc-team-fan-group-composer textarea").waitFor({ state: "visible", timeout: 15000 });
        await page.locator("main.hc-team-fan-group-page .hc-feed-empty").waitFor({ state: "visible", timeout: 15000 });
        const lockedTarget = (await page.locator("main.hc-team-fan-group-page .hc-team-group-posting-target").innerText()).trim();
        if (!lockedTarget.includes("Posting to") || !lockedTarget.includes(teamFixture.name) || !lockedTarget.includes("Fan Group")) errors.push("team-hub group: composer does not explain its locked club/group destination: " + lockedTarget);
        const groupEmpty = (await page.locator("main.hc-team-fan-group-page .hc-feed-empty").innerText()).trim();
        if (!groupEmpty.toLowerCase().includes(("No posts yet — be the first to post for " + teamFixture.name + ".").toLowerCase())) errors.push("team-hub group: real club-specific empty state is missing");
        if (await page.locator("main.hc-team-fan-group-page .hc-feed-empty button").count() !== 1) errors.push("team-hub group: empty-state composer action is missing");
        await page.locator("main.hc-team-fan-group-page .hc-feed-empty button").click();
        const composerFocused = await page.locator("#fan-group-post-body").evaluate(element => element === document.activeElement);
        if (!composerFocused) errors.push("team-hub group: empty-state action did not focus the locked group composer");
        moderatorViewingGroup = true;
        await page.reload({ waitUntil: "domcontentloaded" });
        await page.getByText("Post visible to the group moderator").waitFor({ state: "visible", timeout: 15000 });
        assert.ok(await page.getByRole("button", { name: "Pin", exact: true }).isVisible());
        assert.equal(await page.locator("#fan-group-post-body").count(), 0);
        assert.equal(await page.getByPlaceholder("Write a comment…").count(), 0);
        assert.equal(await page.getByRole("button", { name: "Report", exact: true }).count(), 0);
        moderatorViewingGroup = false;
      }
      if (requestedPath === "/theme-card-audit") {
        const previews = await page.locator("main.hc-card-audit-page .hc-card-audit-preview").count();
        if (previews !== 4) errors.push("theme-card-audit: expected light and dark card and live hub specimens; got " + previews);
        for (const themePreview of ["light", "dark"]) {
          const preview = page.locator(".hc-card-audit-preview[data-theme-preview='" + themePreview + "']");
          assert.equal(await preview.count(), 2, `theme-card-audit: expected both ${themePreview} specimens`);
          for (const selector of [".hc-live-empty", ".hc-live-empty__icon", ".hc-live-section-heading h2 span", ".hc-live-hub-filters", ".hc-live-hub-card"]) {
            if (await preview.locator(selector).count() === 0) errors.push("theme-card-audit/" + themePreview + ": missing " + selector);
          }
          const chip = await preview.locator(".hc-live-state").evaluate((element) => {
            const style = getComputedStyle(element);
            return { background: style.backgroundColor, color: style.color };
          });
          const expected = themePreview === "dark"
            ? { background: "rgb(27, 27, 27)", color: "rgb(245, 245, 240)" }
            : { background: "rgb(248, 248, 246)", color: "rgb(21, 21, 21)" };
          assert.deepEqual(chip, expected, `theme-card-audit: ${themePreview} status chip must use its preview's paired tokens`);
        }
      }
      if (gameSchedulePublished && requestedPath === "/live-games") {
        // The schedule-only product must not request or display live scores.
        const hub = page.locator("main.hc-live-hub-page");
        await hub.getByRole("heading", { name: "Game Schedule", exact: true }).waitFor({ state: "visible" });
        assert.ok(signedSweepMembershipRequests > 0, "Game Schedule must require signed, provider-aware membership verification");
        await hub.getByRole("heading", { name: "No games scheduled yet", exact: true }).waitFor();
        for (const label of ["Upcoming", "My Teams", "Past fixtures"]) {
          assert.equal(await hub.getByRole("button", { name: label, exact: true }).count(), 1, "missing segment: " + label);
        }
        assert.equal(await hub.getByRole("button", { name: "Live Now", exact: true }).count(), 0);
        assert.equal(await hub.locator("select").count(), 0, "a hidden league selector must not replace accessible filters");
        assert.equal(await hub.getByRole("searchbox", { name: "Search games" }).count(), 1);
        assert.equal(await hub.getByText("0 members chatting").count(), 0, "never render zero presence");
        liveGameFixtureMode = "populated";
        await page.reload({ waitUntil: "domcontentloaded", timeout: 20000 });
        await hub.getByRole("heading", { name: "Game Schedule", exact: true }).waitFor({ state: "visible", timeout: 15000 });
        assert.equal(await hub.getByRole("button", { name: "Upcoming", exact: true }).getAttribute("aria-pressed"), "true");
        const cards = hub.getByTestId("scheduled-game-card");
        await cards.first().waitFor({ state: "visible", timeout: 15000 });
        assert.equal(await cards.count(), 1, "only the upcoming fixture appears");
        const sections = hub.locator("section button[aria-expanded]");
        assert.ok(await sections.count() > 0, "country/league groups should be collapsible");
        await sections.first().click();
        assert.equal(await sections.first().getAttribute("aria-expanded"), "false", "league collapse should work");
        assert.equal(await cards.count(), 0);
        await sections.first().click();
        assert.equal(await sections.first().getAttribute("aria-expanded"), "true", "league expand should work");
        const search = hub.getByRole("searchbox", { name: "Search games" });
        await search.fill("zzzz-unmatched-club");
        await hub.getByRole("heading", { name: "No games match these filters", exact: true }).waitFor();
        assert.equal(await cards.count(), 0, "search filters as you type");
        await search.fill("");
        await cards.first().waitFor();
        result.liveHubPopulated = { groups: await sections.count(), cards: await cards.count() };
        await hub.getByRole("button", { name: "Past fixtures", exact: true }).click();
        await hub.getByRole("heading", { name: "Past fixtures", exact: true }).waitFor();
        await cards.nth(1).waitFor();
        assert.equal(await cards.count(), 2, "past excludes both the future and unconfirmed tip-off fixtures");
        assert.equal(await cards.locator('a[href="/fan-live/room/33333333-3333-4333-8333-333333333332"]').count(),0,"future fixture must not leak into past");
        assert.equal(await cards.locator('a[href="/fan-live/room/33333333-3333-4333-8333-333333333334"]').count(),0,"TBD fixture must not leak into past");
        assert.ok(!(await cards.allInnerTexts()).some(text => /52\s*[–-]\s*48|80\s*[–-]\s*74|\bQ3\b/.test(text)), "historical fixture cards must not display scores or periods");
        assert.ok(scheduleRequests.some(request => request.status.includes("scheduled") && !request.status.includes("live") && request.start && request.end), "upcoming query is date-bound and independent of live games");
        assert.ok(scheduleRequests.some(request => request.status.includes("final") && request.start && request.end), "past query is date-bound");
        assert.equal(new URL(page.url()).searchParams.get("tab"), "past");
        await page.reload({ waitUntil: "domcontentloaded", timeout: 20000 });
        await hub.getByRole("heading", { name: "Past fixtures", exact: true }).waitFor();
        await cards.nth(1).waitFor();
        assert.equal(await cards.count(), 2, "a shared or reloaded Past link should still show past fixtures");
        assert.ok(scheduleRequests.every(request => !/(home_score|away_score|period_label|clock_text)/.test(request.select)), "never request scores or live periods");
        await hub.getByRole("button", { name: "Upcoming", exact: true }).click();
        await hub.getByRole("heading", { name: /1 upcoming game$/ }).waitFor();
        liveGameFixtureMode = "empty";
      }
      if (result.themeClass !== theme) errors.push("html theme class mismatch");
      if (result.body !== expectedPage) errors.push("body background mismatch");
      if (result.pageWrapper && result.pageWrapper !== expectedPage) errors.push("main background mismatch");
      if (result.navigationError) errors.push("navigation error");
      if (result.scaffoldMatches?.length) errors.push("rendered scaffold strings: " + result.scaffoldMatches.join(", "));
      const isFanRoute = requestedPath === "/fan-feed" || requestedPath === "/team-hub" || requestedPath.startsWith("/team-hub/groups/") || requestedPath.startsWith("/womens/");
      if (isFanRoute) {
        const fanScaffoldCount = result.scaffoldMatches?.length || 0;
        console.log("FAN_ROUTE_SCAFFOLD_HITS=" + fanScaffoldCount + " route=" + requestedPath);
        if (fanScaffoldCount) errors.push("fan route scaffold hits: " + requestedPath + " -> " + result.scaffoldMatches.join(", "));
      }
      if (result.bodyTopPadding < result.safeAreaTop - 1) errors.push("top safe-area padding missing");
      if (result.headerTop !== null && result.headerTop < result.safeAreaTop - 1) errors.push("header overlaps the status-bar safe area");
      if (result.mainTop !== null && result.mainTop < result.safeAreaTop - 1) errors.push("main content overlaps the status-bar safe area");
      if (result.tabBarBottomClearance !== null && result.tabBarBottomClearance < result.safeAreaBottom - 1) errors.push("bottom tab bar overlaps the home-indicator safe area");
      if (result.criticalControlContrast.length) errors.push("low contrast critical controls: " + JSON.stringify(result.criticalControlContrast));
      if (theme === "dark" && result.whiteSurfaceOffenders.length) errors.push("white surface offenders: " + JSON.stringify(result.whiteSurfaceOffenders));
      if (result.lowContrastText.length) errors.push("low contrast text: " + JSON.stringify(result.lowContrastText));
      if (["/dashboard", "/search", "/teams/b79a5635-4531-4cc9-981d-103f9b61b9c2"].includes(requestedPath)) {
        if (requestedPath.startsWith("/teams/")) {
          await page.getByRole("tab", { name: "Reviews", exact: true }).click();
          await page.locator("#team-reviews-panel").waitFor({ state: "visible" });
        }
        const expectedText = testLanguage === "es"
          ? requestedPath === "/dashboard" ? ["Mi cancha", "Consultar un equipo"]
            : requestedPath === "/search" ? ["Explorar directorios"]
            : ["AÚN NO HAY RESEÑAS APROBADAS"]
          : requestedPath === "/dashboard" ? ["My Court", "Check a Team"]
            : requestedPath === "/search" ? ["Browse directories"]
            : ["No approved reviews yet"];
        await page.waitForFunction(expected => expected.every(text => document.body.innerText.toLocaleUpperCase().includes(text.toLocaleUpperCase())), expectedText, { timeout: 15000 });
        const visibleText = await page.locator("body").innerText();
        const missingText = expectedText.filter((expected) => !visibleText.toLocaleUpperCase().includes(expected.toLocaleUpperCase()));
        if (missingText.length) errors.push("language assertions missing: " + missingText.join(", "));
      }
      // Directory results hydrate after the route shell. Capture populated content,
      // not the temporary scanning/loading placeholder.
      if (requestedPath === "/teams" || requestedPath === "/search?q=Baku") {
        await page.locator(".hc-team-logo--image").first().waitFor({ state: "visible", timeout: 15000 });
        await page.locator(".hc-team-logo--fallback").first().waitFor({ state: "visible", timeout: 15000 });
      }
      // Interactive checks scroll the browser; sticky headers otherwise appear
      // midway down a full-page screenshot. Preserve a true initial viewport.
      // Focus restoration and hydration after an interactive check/reload may
      // override a single scrollTo. Retry the reset until three consecutive
      // animation frames are at the origin; still fail if it cannot settle.
      await page.evaluate(async () => {
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        let stable = 0;
        const deadline = performance.now() + 5000;
        while (stable < 3 && performance.now() < deadline) {
          if (Math.abs(window.scrollY) > 1 || Math.abs(window.scrollX) > 1) {
            stable = 0;
            window.scrollTo({ top: 0, left: 0, behavior: "instant" });
          }
          await new Promise(resolve => requestAnimationFrame(resolve));
          stable = Math.abs(window.scrollY) <= 1 && Math.abs(window.scrollX) <= 1 ? stable + 1 : 0;
        }
      });
      const origin = await page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }));
      assert.ok(Math.abs(origin.x) <= 1 && Math.abs(origin.y) <= 1,
        `Initial screenshot viewport not at origin: ${requestedPath} ${theme} ${testLanguage} ${JSON.stringify(origin)}`);
      if(gameSchedulePublished && requestedPath==="/live-games"){
        const nav=await page.locator(".site-header-global").evaluate(element=>({top:element.getBoundingClientRect().top,bottom:element.getBoundingClientRect().bottom,viewport:innerHeight}));
        if(nav.top < -1 || nav.top > 80 || nav.bottom > nav.viewport) errors.push("Live Games initial viewport header: "+JSON.stringify(nav));
      }
      await page.screenshot({
        path: `${artifactsDir}/routes/${requestedPath.replace(/[^a-z0-9-]+/gi, "_")}-${theme}-${testLanguage}-mobile.png`,
        fullPage: true,
        animations: "disabled",
      });
      if (requestedPath === "/search?q=Baku") {
        await page.locator(".hc-team-logo--image").first().waitFor({ state: "visible", timeout: 10000 });
        await page.locator(".hc-team-logo--fallback").first().waitFor({ state: "visible", timeout: 10000 });
        await page.screenshot({ path: `${artifactsDir}/search-results-approved-and-fallback-${theme}.png`, fullPage: true, animations: "disabled" });
      }
      if (requestedPath === "/teams") {
        await page.locator(".hc-team-logo--image").first().waitFor({ state: "visible", timeout: 10000 });
        await page.locator(".hc-team-logo--fallback").first().waitFor({ state: "visible", timeout: 10000 });
        await page.screenshot({ path: `${artifactsDir}/team-directory-approved-and-fallback-${theme}.png`, fullPage: true, animations: "disabled" });
      }
      if (requestedPath === "/teams/b79a5635-4531-4cc9-981d-103f9b61b9c2") {
        await page.locator(".hc-team-logo--image").first().waitFor({ state: "visible", timeout: 10000 });
        await page.screenshot({ path: `${artifactsDir}/team-profile-approved-logo-${theme}.png`, fullPage: true, animations: "disabled" });
      }
      if (requestedPath === "/teams/a2f9b1c4-92a3-4c89-bdd4-1d8e57a7c8f0") {
        await page.locator(".hc-team-logo--fallback").first().waitFor({ state: "visible", timeout: 10000 });
        await page.screenshot({ path: `${artifactsDir}/team-profile-hexagon-fallback-${theme}.png`, fullPage: true, animations: "disabled" });
      }
      if (requestedPath === "/admin/team-logos" && testLanguage === "en") {
        await page.getByRole("button", { name: "Search teams by name, city or country" }).click();
        const teamSearch = page.getByRole("dialog").locator("input").first();
        await teamSearch.waitFor({ state: "visible", timeout: 10000 });
        await teamSearch.fill("A.B.B Ego Spor");
        await page.getByRole("button", { name: /A\.B\.B Ego Spor/ }).click();
        await page.getByRole("button", { name: "Fetch candidate previews" }).waitFor({ state: "visible", timeout: 10000 });
        await page.getByLabel("Logo tile background").waitFor({ state: "visible", timeout: 10000 });
        await page.getByLabel("Logo tile background").selectOption("light");
        await page.locator("textarea").first().fill("https://official.example/club");
        await page.route("**/api/admin/team-logo-candidate", route => route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify({
            imageData: "data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20viewBox%3D%220%200%20100%20100%22%3E%3Crect%20width%3D%22100%22%20height%3D%22100%22%20fill%3D%22%23FF5A1F%22%2F%3E%3C%2Fsvg%3E",
            mimeType: "image/svg+xml",
            imageUrl: "https://official.example/logo.svg",
          }),
        }));
        await page.getByRole("button", { name: "Fetch candidate previews" }).click();
        await page.locator('img[alt="Logo candidate preview"]').waitFor({ state: "visible", timeout: 10000 });
        await page.screenshot({ path: `${artifactsDir}/admin-logo-candidate-approval-flow-${theme}.png`, fullPage: true, animations: "disabled" });
      }
      // UI-FINAL: apply viewport overflow coverage to every route in the existing
      // light/dark route sweep, not only dashboard, feed and admin directory.
      const pageOverflow = await page.evaluate(() => {
        const viewport = document.documentElement.clientWidth;
        return Array.from(document.querySelectorAll("main *, header.site-header-global *, nav *"))
          .filter(element => {
            const style = getComputedStyle(element);
            if (style.display === "none" || style.visibility === "hidden" || style.position === "fixed") return false;
            let ancestor = element.parentElement;
            while (ancestor && ancestor !== document.body) {
              const ancestorStyle = getComputedStyle(ancestor);
              if (["auto", "scroll"].includes(ancestorStyle.overflowX)) {
                const bounds = ancestor.getBoundingClientRect();
                if (bounds.left >= -2 && bounds.right <= viewport + 2 && ancestor.clientWidth > 0) return false;
              }
              ancestor = ancestor.parentElement;
            }
            const rect = element.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0 && (rect.left < -2 || rect.right > viewport + 2);
          })
          .slice(0, 10)
          .map(element => ({ tag: element.tagName.toLowerCase(), className: typeof element.className === "string" ? element.className.slice(0, 80) : "" }));
      });
      if (pageOverflow.length) errors.push("viewport overflow: " + JSON.stringify(pageOverflow));
      routeSweepResults.push({ theme, ...result, status: errors.length ? "FAIL" : result.pageWrapper ? "PASS" : "NO_MAIN", reason: errors.join("; ") || (result.pageWrapper ? "" : "route rendered no main element") });
    }
    await context.close();
  }
  if (!dashboardOnly) {
    console.log("THEME_COMPONENT_INVENTORY=" + JSON.stringify(themeComponentInventory, null, 2));
    console.log("THEME_ROUTE_SWEEP=" + JSON.stringify(routeSweepResults, null, 2));
  }
  const failures = routeSweepResults.filter(result => result.status === "FAIL");
  assert.equal(failures.length, 0, "Theme route failures: " + failures.map(result => `${result.theme} ${result.requestedPath}: ${result.reason}`).join("; "));

} finally {
  await browser.close();
}
console.log("THEME_COMPUTED_STYLES=" + JSON.stringify(results, null, 2));
