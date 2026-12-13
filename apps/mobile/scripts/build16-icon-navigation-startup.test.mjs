import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
test("all fifteen icon choices are synchronized with native registration and preserve original artwork", () => {
  const ui = read("../components/AlternateIcons.tsx"), swift = read("../modules/hoopcheck-icons/ios/HoopcheckIconsModule.swift"), plugin = read("../plugins/withAlternateIcons.cjs");
  const names = [...ui.matchAll(/name: "([A-Za-z]+)", label:/g)].map(m => m[1]);
  assert.deepEqual(names, ["Classic","Blackout","Orange","Whiteout","Gold","Chrome","ElectricBlue","Stealth","Court","RoyalPurple","Championship","Emerald","RoseGold","Ice","USA"]);
  assert.ok(swift.includes('AsyncFunction("available")') && swift.includes("installedIcons().contains(name)"));
  assert.ok(ui.includes("registered.includes(current)") && ui.includes("available.includes(name)"));
  for (const name of names) { assert.ok(swift.includes('"'+name+'"')); if(name !== "Classic") assert.ok(plugin.includes('"'+name+'"')); }
  assert.ok(plugin.includes('assets", "app-icon.png"'));
  assert.ok(plugin.includes('Object.keys(icons).join(" ")'));
});
test("startup reuses branded loader while keeping recovery and authentication", () => {
  const lock = read("../components/AppLock.tsx");
  assert.ok(lock.includes('<HoopCheckLoading label="Preparing HoopCheck…" />'));
  for (const marker of ["MfaChallenge", "retryStartup?.()", "retryRestore()", "security.retry()", "normalSignIn()", "lockScreenRequired("]) assert.ok(lock.includes(marker));
});
test("related routes select the proper navigation destination", () => {
  const tab = read("../components/TabBar.tsx");
  for (const marker of ["feed-welcome|hoopgroups", "settings|membership|connections|about", 'path === "/fan-live" ? 0', "account ? 4", "keyboardVisible", "useSafeAreaInsets"]) assert.ok(tab.includes(marker));
});

test("motion is bounded and icon previews use the original asset", () => {
  const loader = read("../components/HoopCheckLoading.tsx"), tab = read("../components/TabBar.tsx"), ui = read("../components/AlternateIcons.tsx"), plugin = read("../plugins/withAlternateIcons.cjs");
  assert.ok(loader.includes("<BrandLogo />") && read("../components/BrandLogo.tsx").includes("animated = false") && loader.includes("!reduced && foreground"));
  assert.ok(loader.includes("cancelAnimation(phase)"));
  assert.doesNotMatch(tab, /withSpring|withTiming|AnimatedTabIcon/);
  assert.ok(ui.includes('require("../assets/app-icon.png")'));
  assert.ok(ui.includes("reduced ? undefined : FadeIn.duration(motion.fade)"));
  assert.ok(plugin.includes('JSON.stringify(Object.keys(icons).join(" "))'));
});

test("onboarding uses the existing reduced-motion-aware brand reveal", () => {
  const onboarding=read("../components/Onboarding.tsx"); assert.ok(onboarding.includes("<BrandLogo />") && onboarding.includes("<Reveal key={step}>")); assert.match(read("../components/Motion.tsx"),/entering=\{reduced \? undefined : FadeIn/);
  assert.ok(read("../components/BrandLockup.tsx").includes("animated && !reduced"));
});

test("membership reveal is limited to the status card, never purchase controls", () => {
  const membership = read("../app/membership.tsx");
  assert.equal((membership.match(/<Reveal>/g) || []).length, 1);
  const reveal = membership.slice(membership.indexOf("<Reveal>"), membership.indexOf("</Reveal>"));
  assert.ok(reveal.includes("Membership status"));
  assert.ok(!reveal.includes("<Button"));
  assert.ok(!reveal.includes("store.purchase"));
});

test("icon palettes agree with artwork and preserve older native binaries", () => {
  const ui = read("../components/AlternateIcons.tsx"), plugin = read("../plugins/withAlternateIcons.cjs");
  const options = [...ui.matchAll(/name: "([A-Za-z]+)", label: "[^"]+", plate: "(#[A-Fa-f0-9]+)", dark: (true|false)/g)];
  assert.equal(options.length, 15);
  for (const [,name,plate,dark] of options.slice(1)) assert.ok(plugin.includes('"'+name+'": { background: "'+plate+'", dark: '+dark+' }'));
  assert.ok(ui.includes("choices.slice(0, 9)") && ui.includes("!modern ? appIcon"));
  assert.ok(plugin.includes("hoopcheck-mark-light.png") && plugin.includes("hoopcheck-mark.png"));
  assert.ok(plugin.includes("width: 1024, height: 1024") && plugin.includes("removeAlpha()"));
});
