import assert from "node:assert/strict";
import { test } from "node:test";
import { tipOffOrange, tipOffPalette } from "../src/native/tipOffPalette.ts";
import { appearanceChoices, themeIsDark } from "../src/native/themePreference.ts";
import { restorePreferences, createPreferenceWriter, defaultPreferences } from "../src/native/preferenceStore.ts";
import { appTextFont } from "../src/native/appTextFont.ts";

function luminance(hex) {
  return [1, 3, 5].reduce((sum, start, index) => {
    const x = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return sum + [0.2126, 0.7152, 0.0722][index] * (x < 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  }, 0);
}
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + 0.05) / (Math.min(luminance(a), luminance(b)) + 0.05);

test("Tip-Off keeps regular text and orange actions legible on both platforms", () => {
  assert.equal(tipOffOrange,"#FF5A1F");
  for (const os of ["ios","android"]) for (const [dark,orange] of [[false,false],[true,false],[true,true]]) {
    const colors=tipOffPalette(dark,os,orange);
    for (const surface of [colors.background,colors.surface,colors.elevatedSurface,colors.nav]) {
      for (const ink of [colors.foreground,colors.muted,colors.accentText]) assert.ok(contrast(surface,ink)>=4.5,[os,dark,surface,ink]);
    }
    assert.ok(contrast(colors.accentSurface,colors.foreground)>=4.5);
    assert.ok(contrast(tipOffOrange,"#211009")>=4.5);
    assert.ok(contrast(colors.errorSurface,colors.error)>=4.5);
  }
  assert.notEqual(tipOffPalette(true,"ios").nav,tipOffPalette(true,"android").nav);
});
test("Tip-Off restores all three choices without affecting the app lock",async()=>{
  let saved;
  const writer=createPreferenceWriter({...defaultPreferences,appLock:true},async prefs=>{saved=JSON.stringify(prefs);});
  assert.deepEqual(appearanceChoices,["light","dark","tipoff-orange"]);
  for (const retired of ["midnight","orange","system"]) assert.equal(restorePreferences(JSON.stringify({theme:retired})).theme,"dark");
  for (const theme of appearanceChoices) {
    await writer.update({theme});
    assert.equal(restorePreferences(saved).theme,theme);
    assert.equal(themeIsDark(theme),theme!=="light");
    assert.equal(restorePreferences(saved).appLock,true);
  }
});
test("HoopCheck Display and Barlow preserve native fallback for unsupported glyphs",()=>{
  assert.equal(appTextFont(true,"Welcome back",{heading:true}),"HoopCheckDisplay");
  assert.equal(appTextFont(true,"Pro Hooper",{weight:"600"}),"HCBarlowSemi");
  assert.equal(appTextFont(true,"Mañana",{}),"HCBarlow");
  assert.equal(appTextFont(true,"العربية",{heading:true}),null);
  assert.equal(appTextFont(true,"Court 🏀",{}),null);
});
