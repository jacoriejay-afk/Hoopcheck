import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveBundleTokens, safeBundleInk, themeContrast, opaqueBundleColor, numericFont } from "../src/native/bundleThemeRuntime.ts";
import { restorePreferences, createPreferenceWriter, defaultPreferences } from "../src/native/preferenceStore.ts";
import { themeFamily, themeChoiceLabel, themeIsDark } from "../src/native/themePreference.ts";
test("the seven approved looks keep their exact canvas, translucent card, and accent tokens", () => {
  for(const [family,mode,canvas,surface,accent,corner] of [
    ["asphalt","standard","#151515","rgba(25,25,25,.76)","#ff5a1f","16px"],
    ["asphalt","light","#dad4c6","rgba(255,255,255,.62)","#ff5a1f","16px"],
    ["asphalt","darker","#0a0a0a","rgba(13,13,13,.9)","#ff5a1f","16px"],
    ["asphalt","alternate","#2c1408","rgba(133,54,17,.48)","#ff5a1f","16px"],
    ["night","standard","#07090f","rgba(16,22,35,.9)","#ff6a2b","14px"],
    ["playground","standard","#f4edde","#fffdf4","#ff5a1f","5px"],
    ["mixtape","standard","#ede8dc","#fffef9","#ff5a1f","3px"],
  ]){
    const c=resolveBundleTokens(family,mode);
    assert.deepEqual([c["--bg"],c["--surface"],c["--accent"],c["--radius"]],[canvas,surface,accent,corner]);
    assert.ok(themeContrast(c["--ink"],opaqueBundleColor(surface,canvas))>=4.5);
    assert.ok(themeContrast(accent,safeBundleInk(c["--on-accent"],accent,"#151515"))>=4.5);
  }
  assert.equal(numericFont("mixtape"),"HCAnton");
  assert.equal(numericFont("night"),"HCOswald");
});
test("new choices persist without modifying access or existing Asphalt keys",async()=>{
  let saved="";
  const writer=createPreferenceWriter({...defaultPreferences, appLock:true},async prefs=>{saved=JSON.stringify(prefs)});
  for(const value of ["night","playground","mixtape","dark","light","midnight","orange"]){
    await writer.update({theme:value});
    assert.equal(restorePreferences(saved).theme,value);
    assert.equal(restorePreferences(saved).appLock,true);
  }
  assert.equal(defaultPreferences.theme,"dark");
  assert.equal(themeFamily("orange"),"asphalt");
  assert.equal(themeChoiceLabel("orange","System","Light"),"Asphalt · Alternate");
  assert.equal(themeIsDark("mixtape","dark"),false);
  assert.equal(themeIsDark("night","light"),true);
});
