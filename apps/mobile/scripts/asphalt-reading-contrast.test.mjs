import assert from "node:assert/strict";
import { test } from "node:test";
import { opaqueBundleColor, resolveBundleTokens, themeContrast } from "../src/native/bundleThemeRuntime.ts";
import { tipOffControlColors, tipOffFinish, tipOffOrange, tipOffPalette } from "../src/native/tipOffPalette.ts";

const readable = (ink, surface, label, floor = 4.5) => {
  const ratio = themeContrast(ink, surface);
  assert.ok(ratio >= floor, `${label}: ${ratio.toFixed(2)}:1, need ${floor}:1`);
};

for (const [mode, dark, warm] of [["Standard", true, false], ["Light", false, false], ["Warm", true, true]]) {
  for (const os of ["ios", "android", "web"]) {
    test(`${mode} ${os}: opaque text, reading surfaces and shared control states meet AA`, () => {
      const palette = tipOffPalette(dark, os, warm);
      const finish = tipOffFinish(dark, os, warm);
      const surfaces = { background: palette.background, surface: palette.surface, elevated: palette.elevatedSurface,
        selected: palette.accentSurface, nav: palette.nav, inset: finish.inset, heroStart: finish.heroStart, heroEnd: finish.heroEnd };
      for (const [name, bg] of Object.entries(surfaces)) {
        assert.match(bg, /^#[\da-f]{6}$/i, name);
        for (const role of ["foreground", "muted", "accentText"]) readable(palette[role], bg, `${role} on ${name}`);
        readable(palette.foreground, bg, `display on ${name}`, 3);
      }
      readable(palette.error, palette.errorSurface, "error message");
      readable(palette.success, palette.successSurface, "success message");
      for (const secondary of [false, true]) for (const disabled of [false, true]) for (const pressed of [false, true]) {
        const colors = tipOffControlColors(palette, secondary, disabled, pressed);
        assert.match(colors.ink, /^#[\da-f]{6}$/i);
        assert.match(colors.background, /^#[\da-f]{6}$/i);
        readable(colors.ink, colors.background, `control ${secondary}/${disabled}/${pressed}`);
        if (!secondary && !disabled) assert.equal(colors.background, tipOffOrange);
      }
    });
  }
}

for (const mode of ["standard", "light", "darker", "alternate"]) {
  test(`bundled Asphalt ${mode}: ink works on bare canvas, both composites and orange`, () => {
    const t = resolveBundleTokens(mode);
    for (const surface of ["--bg", "--surface", "--surface2", "--tabbg"]) {
      const bg = opaqueBundleColor(t[surface], t["--bg"]);
      readable(t["--ink"], bg, surface);
      readable(t["--muted"], bg, surface);
    }
    readable(t["--on-accent"], t["--accent"], "button label");
  });
}
