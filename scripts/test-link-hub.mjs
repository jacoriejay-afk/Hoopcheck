import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { signupLink } from "../app/links/campaign.mjs";
test("bio campaign tags are allowlisted and do not forward arbitrary input", () => {
  assert.equal(signupLink("instagram"), "/signup?utm_source=instagram&utm_medium=link_in_bio&utm_campaign=hoopcheck_links");
  assert.equal(signupLink("tiktok").includes("utm_source=tiktok"), true);
  for (const input of [undefined, ["instagram"], "https://example.org", "instagram&referral=secret"]) {
    assert.equal(signupLink(input), "/signup?utm_source=hoopcheck&utm_medium=link_in_bio&utm_campaign=hoopcheck_links");
  }
});
test("bio destinations exist and use native logo/fonts and guest-only nav", () => {
  const page = readFileSync(new URL("../app/links/page.tsx", import.meta.url), "utf8");
  const controls = readFileSync(new URL("../app/links/BioLinkControls.tsx", import.meta.url), "utf8");
  for (const route of [...page.matchAll(/href: "(\/[^"]*)"/g), ...controls.matchAll(/href: "(\/[^"]*)"/g)].map(m=>m[1])) {
    assert.ok(existsSync(new URL("../app"+(route === "/" ? "" : route)+"/page.tsx", import.meta.url)), route);
  }
  assert.match(page, /<Logo variant="full"/);
  assert.match(controls, /if \(signedIn\) return null/);
  const css = readFileSync(new URL("../app/links/links.module.css", import.meta.url), "utf8");
  assert.match(css, /var\(--font-display\)/);
  assert.match(css, /var\(--font-sans\)/);
});

import { getWebTabOwner } from "../lib/web-tab-owner.mjs";
test("web tab ownership follows the app on nested destinations", () => {
  const cases = {Home:["/","/dashboard","/team-hub","/live-games","/fan-live"],HoopFeed:["/feed","/fan-feed","/reels","/hoopgroups","/team-hub/groups/123"],Search:["/search","/directory","/teams/123","/womens/leagues/123","/players/123","/coaches/123"],Alerts:["/notifications"],HoopChat:["/messages","/messages/123"],Account:["/account/security","/profile","/membership","/settings"]};
  for (const [tab, routes] of Object.entries(cases)) for (const route of routes) assert.equal(getWebTabOwner(route), tab, route);
  for (const route of ["/login","/admin","/team-hub-other","/feedback"]) assert.equal(getWebTabOwner(route), null, route);
});
test("link hub keeps primary access and groups secondary destinations", () => {
  const page = readFileSync(new URL("../app/links/page.tsx", import.meta.url), "utf8");
  assert.match(page, /signupLink\(params\.utm_source\)/);
  assert.match(page, /title: "Basketball directories", compact: true/);
  assert.match(page, /title: "Our story & business", compact: true/);
  assert.match(page, /<details className=\{styles\.disclosure\}/);
  assert.match(page, /<GuestBioNavigation \/>/);
});

test("courtside remodel retains the public brand, guest nav and tracked signup", () => {
 const page = readFileSync(new URL("../app/links/page.tsx", import.meta.url), "utf8");
 assert.match(page, /styles\.courtArt/);
 assert.match(page, /styles\.hubGrid/);
 assert.match(page, /linkIcons\[item\.href\]/);
 assert.match(page, /signupLink\(params\.utm_source\)/);
});


test("bio exposes the confirmed Instagram and Facebook links, and uses an app-style dock with working web destinations", () => {
  const rootPath = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const page = rootPath("app/links/page.tsx"), layout = rootPath("app/layout.tsx"), controls = rootPath("app/links/BioLinkControls.tsx");
  const official = layout.match(/sameAs: \["(https:\/\/www\.instagram\.com\/[^"]+)"\]/)?.[1];
  assert.equal(official, "https://www.instagram.com/_hoopcheck/");
  assert.deepEqual([...page.matchAll(/href="(https:[^"]+)"/g)].map(m=>m[1]), [official, "https://www.facebook.com/share/1E2g32zj8o/?mibextid=wwXIfr"]);
  assert.match(page, /aria-label="Follow HoopCheck"/);
  assert.ok(page.indexOf("Follow HoopCheck") < page.indexOf("styles.hubGrid"));
  assert.deepEqual([...controls.matchAll(/label: "([^"]+)", href: "([^"]+)"/g)].map(m=>m.slice(1)),
    [["Home","/"],["Search","/search"],["HoopFeed","/feed"],["HoopChat","/messages"],["Account","/login"]]);
  assert.match(controls, /label: "HoopFeed", href: "\/feed", primary: true/);
  assert.doesNotMatch(page, /App Store|Google Play/);
});
