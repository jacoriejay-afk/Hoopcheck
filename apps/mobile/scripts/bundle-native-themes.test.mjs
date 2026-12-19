import { test } from "node:test";
import assert from "node:assert/strict";
import { resolveBundleTokens, safeBundleInk, themeContrast, opaqueBundleColor } from "../src/native/bundleThemeRuntime.ts";
import { restorePreferences, createPreferenceWriter, defaultPreferences } from "../src/native/preferenceStore.ts";
import { appearanceChoices, themeChoiceLabel, themeIsDark } from "../src/native/themePreference.ts";
test("the four approved Asphalt modes keep their exact canvas, translucent card, and accent tokens", () => {
  for(const [mode,canvas,surface,accent,corner] of [
    ["standard","#151515","rgba(25,25,25,.76)","#ff5a1f","16px"],
    ["light","#dad4c6","rgba(255,255,255,.62)","#ff5a1f","16px"],
    ["darker","#0a0a0a","rgba(13,13,13,.9)","#ff5a1f","16px"],
    ["alternate","#2c1408","rgba(133,54,17,.48)","#ff5a1f","16px"],
  ]){
    const c=resolveBundleTokens(mode);
    assert.deepEqual([c["--bg"],c["--surface"],c["--accent"],c["--radius"]],[canvas,surface,accent,corner]);
    assert.ok(themeContrast(c["--ink"],opaqueBundleColor(surface,canvas))>=4.5);
    assert.ok(themeContrast(accent,safeBundleInk(c["--on-accent"],accent,"#151515"))>=4.5);
  }
});
test("Tip-Off choices persist without modifying account preferences",async()=>{
  let saved="";
  const writer=createPreferenceWriter({...defaultPreferences, appLock:true},async prefs=>{saved=JSON.stringify(prefs)});
  for(const value of appearanceChoices){
    await writer.update({theme:value});
    assert.equal(restorePreferences(saved).theme,value);
    assert.equal(restorePreferences(saved).appLock,true);
  }
  assert.equal(defaultPreferences.theme,"dark");
  for(const retired of ["system","night","playground","mixtape","midnight","orange"]) assert.equal(restorePreferences(JSON.stringify({theme:retired})).theme,"dark");
  assert.equal(themeChoiceLabel("dark","Light"),"Dark");
  assert.equal(themeChoiceLabel("tipoff-orange","Light"),"TIP-OFF Orange");
  assert.equal(themeIsDark("tipoff-orange"),true);
  assert.equal(themeIsDark("light"),false);
  assert.equal(themeIsDark("dark"),true);
});
