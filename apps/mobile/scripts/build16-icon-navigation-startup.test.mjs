import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
test("all nine icon choices are synchronized with native registration and use the same files in settings and iOS", () => {
  const ui = read("../components/AlternateIcons.tsx"), swift = read("../modules/hoopcheck-icons/ios/HoopcheckIconsModule.swift"), plugin = read("../plugins/withAlternateIcons.cjs");
  const names = [...ui.matchAll(/name: "([A-Za-z]+)", label:/g)].map(m => m[1]);
  assert.deepEqual(names, ["Classic","Blackout","Orange","Whiteout","Gold","Chrome","ElectricBlue","Stealth","Court"]);
  for (const name of names) { assert.ok(swift.includes('"'+name+'"')); if(name !== "Classic") assert.ok(plugin.includes('"'+name+'"')); }
  assert.match(plugin, /assets", "alternate-icons"/);
  assert.match(plugin, /fs\.copyFile\(source, path\.join\(directory, "Icon\.png"\)\)/);
  assert.ok(plugin.includes('icons.join(" ")'));
  const records = names.slice(1).map(name => {
    assert.ok(ui.includes(`require("../assets/alternate-icons/${name}.png")`));
    const data = readFileSync(new URL(`../assets/alternate-icons/${name}.png`, import.meta.url));
    assert.equal(data.subarray(1,4).toString(), "PNG");
    assert.equal(data.readUInt32BE(16),1024);
    assert.equal(data.readUInt32BE(20),1024);
    assert.equal(data[25],2, "iOS alternate icon should be opaque RGB");
    return data.toString("base64");
  });
  assert.equal(new Set(records).size,8, "each alternate should be a distinct file");
});
test("startup uses the Home skeleton while keeping recovery and authentication", () => {
  const lock = read("../components/AppLock.tsx");
  assert.ok(lock.includes('<StartupHomeSkeleton />'));
  assert.doesNotMatch(lock, /<AppOpening/);
  for (const marker of ["MfaChallenge", "retryStartup?.()", "retryRestore()", "security.retry()", "normalSignIn()", "lockScreenRequired("]) assert.ok(lock.includes(marker));
});
test("related routes select the proper navigation destination", () => {
  const tab=read("../components/TabBar.tsx"),routes=read("../src/native/mainDock.ts");
  assert.match(tab,/mainDockSelection\(path,dockLayout==="feed"\|\|dockLayout==="chat-feed"\)/); assert.match(tab,/useSafeAreaInsets/);
  assert.match(routes,/feed-welcome\|hoopgroups/); assert.match(routes,/settings\|appearance\|connections\|membership/);
});

test("motion is bounded and icon previews use their selected artwork", () => {
  const loader = read("../components/HoopCheckLoading.tsx"), tab = read("../components/TabBar.tsx"), ui = read("../components/AlternateIcons.tsx"), plugin = read("../plugins/withAlternateIcons.cjs");
  assert.ok(loader.includes("<BrandLogo />") && read("../components/BrandLogo.tsx").includes("animated = false") && loader.includes("!reduced && foreground"));
  assert.ok(loader.includes("cancelAnimation(phase)"));
  assert.doesNotMatch(tab, /withSequence|AnimatedTabIcon/);
  assert.match(tab,/animate=\{Platform.OS==="ios"&&!reduced\}/);
  assert.match(read("../src/motion/config.ts"),/tabSettle: 200/);
  assert.ok(ui.includes('require("../assets/app-icon.png")'));
  assert.ok(ui.includes("reduced ? undefined : FadeIn.duration(motion.fade)"));
  assert.ok(plugin.includes('JSON.stringify(icons.join(" "))'));
});

test("onboarding uses the existing reduced-motion-aware brand reveal", () => {
  const onboarding=read("../components/Onboarding.tsx"); assert.ok(onboarding.includes('<BrandLockup size={46} ink="#FFFFFF" monochrome />') && onboarding.includes("<Reveal key={step}>")); assert.match(read("../components/Motion.tsx"),/entering=\{reduced \? undefined : FadeIn/);
  assert.ok(read("../components/BrandLockup.tsx").includes("animated && !reduced"));
});

test("membership reveal is limited to the status card, never purchase controls", () => {
  const membership = read("../app/membership.tsx");
  assert.equal((membership.match(/<Reveal>/g) || []).length, 1);
  const reveal = membership.slice(membership.indexOf("<Reveal>"), membership.indexOf("</Reveal>"));
  assert.match(reveal,/membershipAccessText\(language,"status"\)/);
  assert.match(reveal,/membershipAccessText\(language,"free"\)/);
  assert.match(reveal,/accessibilityRole="header"/);
  assert.ok(!reveal.includes("<Button"));
  assert.ok(!reveal.includes("store.purchase"));
});
