import assert from "node:assert/strict";
import { test } from "node:test";
import { glassChoices, glassMaterial, normalizeGlassPreference } from "../src/native/glassPreference.ts";
import { restorePreferences, createPreferenceWriter } from "../src/native/preferenceStore.ts";
import { subscribeThemePreference, getGlassPreference, setGlassPreference } from "../src/native/themePreference.ts";

test("device preference survives save and reload without changing theme, lock or onboarding", async () => {
  const before = { theme: "midnight", appLock: true, onboardingDone: true, haptics: false };
  let saved;
  const store = createPreferenceWriter(restorePreferences(JSON.stringify(before)), next => { saved = JSON.stringify(next); });
  await store.update({glass: "tinted"});
  assert.deepEqual(restorePreferences(saved), { ...before, glass: "tinted" });
  assert.equal(restorePreferences('{"glass":"invalid"}').glass, "system");
  assert.equal(normalizeGlassPreference(restorePreferences(JSON.stringify(before)).glass), "system");
});

test("one app-wide material subscription notifies every mounted surface", () => {
  let a = 0, b = 0;
  const unsubA = subscribeThemePreference(() => a++), unsubB = subscribeThemePreference(() => b++);
  try {
    setGlassPreference("clear"); setGlassPreference("clear"); setGlassPreference("tinted");
    assert.equal(getGlassPreference(), "tinted");
    assert.deepEqual([a,b],[2,2]);
    unsubB(); setGlassPreference("solid");
    assert.deepEqual([a,b],[3,2]);
  } finally { unsubA(); unsubB(); setGlassPreference("system"); }
});

test("Reduce Transparency overrides every glass finish and content is always opaque", () => {
  for (const choice of glassChoices) {
    assert.equal(glassMaterial(choice, true).opaque, true);
    assert.equal(glassMaterial(choice, false, false).opaque, true);
  }
  assert.deepEqual(glassMaterial("clear", false), {opaque:false, style:"clear", brandTint:false});
  assert.deepEqual(glassMaterial("tinted", false), {opaque:false, style:"regular", brandTint:true});
  assert.equal(glassMaterial("solid", false).opaque, true);
});
