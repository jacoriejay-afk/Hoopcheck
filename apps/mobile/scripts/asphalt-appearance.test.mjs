import assert from "node:assert/strict";
import { test } from "node:test";
import { asphaltPaint, asphaltPalettes } from "../src/native/asphaltPalette.ts";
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

test("Asphalt keeps normal-sized copy and actions readable in each palette", () => {
  assert.equal(asphaltPaint, "#FF5A1F");
  assert.equal(asphaltPalettes.asphalt.background, "#151515");
  assert.equal(asphaltPalettes.asphalt.surface, "#1E1E1E");
  for (const [mode, colors] of Object.entries(asphaltPalettes)) {
    for (const paper of [colors.background, colors.surface, colors.elevatedSurface, colors.input, colors.accentSurface]) {
      for (const ink of [colors.foreground, colors.muted, colors.accentText]) {
        assert.ok(contrast(paper, ink) >= 4.5, [mode, paper, ink].join(" "));
      }
    }
    assert.ok(contrast(colors.chip, colors.onChip) >= 4.5);
    assert.ok(contrast(colors.errorSurface, colors.error) >= 4.5);
    assert.ok(contrast(asphaltPaint, "#151515") >= 4.5);
  }
});

test("Orange persists, older Midnight remains Darker, and app lock is unaffected", async () => {
  let saved;
  const writer = createPreferenceWriter({ ...defaultPreferences, appLock: true }, async prefs => { saved = JSON.stringify(prefs); });
  assert.deepEqual(appearanceChoices, ["system", "dark", "light", "midnight", "orange", "night", "playground", "mixtape"]);
  assert.equal(restorePreferences('{"theme":"midnight"}').theme, "midnight");
  assert.equal(themeIsDark("orange", "light"), true);
  await writer.update({ theme: "orange" });
  assert.equal(restorePreferences(saved).theme, "orange");
  assert.equal(restorePreferences(saved).appLock, true);
});

test("Oswald is for headings and Archivo is for copy, without forcing unsupported scripts", () => {
  assert.equal(appTextFont(true, "Asphalt Home", { heading: true }), "HCOswald");
  assert.equal(appTextFont(true, "Pro Hooper", { weight: "600" }), "HCArchivoSemi");
  assert.equal(appTextFont(true, "Mañana", {}), "HCArchivo");
  assert.equal(appTextFont(true, "العربية", { heading: true }), null);
  assert.equal(appTextFont(true, "Court 🏀", {}), null);
});
