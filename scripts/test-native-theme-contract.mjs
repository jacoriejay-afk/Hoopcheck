import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");

// Stub the platform imports of apps/mobile/src/theme.ts so the pure theme
// factory can run under node, mirroring scripts/test-live-game-status.mjs.
const stub = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const reactStub = stub("export const useSyncExternalStore = (subscribe, getSnapshot) => getSnapshot();");
const rnStub = stub("export const Platform = { OS: 'ios', select: choices => choices.ios ?? choices.default }; export const useColorScheme = () => 'light'; export const StyleSheet = { hairlineWidth: 1 };");
const prefStub = stub("export const getThemePreference = () => 'light'; export const getGlassPreference = () => 'system'; export const getServerGlassPreference = () => 'system'; export const getServerThemePreference = () => 'light'; export const subscribeThemePreference = () => () => {}; export const themeIsDark = () => false;");

let compiled = ts.transpileModule(read("apps/mobile/src/theme.ts"), {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
compiled = compiled
  .replace(/from\s*"react"/, `from "${reactStub}"`)
  .replace(/from\s*"react-native"/, `from "${rnStub}"`)
  .replace(/from\s*"\.\/native\/themePreference"/, `from "${prefStub}"`);
const { getEntryTheme, tokens } = await import("data:text/javascript;base64," + Buffer.from(compiled).toString("base64"));

const light = getEntryTheme(false);
const dark = getEntryTheme(true);
const midnight = getEntryTheme(true, true);

// (a) Every theme variant exposes the same token keys (F-10 both-theme discipline).
assert.deepEqual(Object.keys(light).sort(), Object.keys(dark).sort(), "light/dark theme keys must match");
assert.deepEqual(Object.keys(light).sort(), Object.keys(midnight).sort(), "light/midnight theme keys must match");

// (b) Native editorial sections are open with a flat control edge and a hairline.
for (const [name, theme] of [["light", light], ["dark", dark], ["midnight", midnight]]) {
  assert.equal(theme.radius.card, 0, `${name} section must not draw a rounded card frame`);
  assert.equal(theme.radius.control, 3, `${name} control keeps a restrained edge`);
  assert.equal(theme.radius.hero, 0, `${name} hero sits on the canvas`);
  assert.equal(theme.radius.pill, 999, `${name} badge radius must be 999`);
  assert.equal(theme.cardRadius, theme.radius.card, `${name} cardRadius alias remains consistent`);
  assert.equal(theme.rule, 1, "the rule resolves to the platform hairline");
}
assert.equal(tokens.brand.orange, "#FF5A1F");
const luma = hex => Array.from(hex.matchAll(/[0-9a-f]{2}/gi)).map(([v]) => parseInt(v, 16) / 255)
  .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
for (const theme of [light, dark, midnight]) {
  assert.equal(theme.foreground, "#FFFFFF");
  for (const color of [theme.accent, theme.accentText, theme.accentSoft]) assert.equal(color, tokens.brand.orange);
  for (const front of [theme.foreground, theme.accentText, theme.muted]) {
    for (const back of [theme.background, theme.surface]) {
      assert.ok((luma(front) + .05) / (luma(back) + .05) >= 4.5, `reading contrast ${front} on ${back}`);
    }
  }
}
assert.deepEqual([light.background, dark.background, midnight.background], ["#0B0B0B", "#050505", "#000000"]);
assert.deepEqual([light.dark, dark.dark, midnight.dark], [false, true, true]);
assert.equal(tokens.type.display.fontFamily, "HoopCheckDisplay");

// (e) Glass tint is a theme token in every variant and navy-free (F-7).
for (const theme of [light, dark, midnight]) assert.ok(theme.glassTint, "glassTint token must exist in every theme");
const themeSource = read("apps/mobile/src/theme.ts");
for (const legacy of ["#182B43", "#EAF1FC", "#FF6A00", "#FF5500", "#AF4218", "#F5F7FA", "#131B2B", "#526275", "#D2DAE5"]) {
  assert.ok(!themeSource.includes(legacy), `theme.ts must not contain legacy value ${legacy}`);
}

// F-2 regression guard: the sign-in screen carries no hard-coded hex colors.
const signIn = read("apps/mobile/app/sign-in.tsx");
assert.doesNotMatch(signIn, /#[0-9A-Fa-f]{6}/, "sign-in.tsx must use theme tokens, not hard-coded hex colors");

// (f) Directory rows and review sections have dividers, not rounded boxes.
for (const [file, pattern] of [
  ["apps/mobile/app/coaches.tsx", /card: \{[^}]*borderBottomWidth:/],
  ["apps/mobile/components/LeagueDirectoryScreen.tsx", /card: \{[^}]*borderBottomWidth:/],
  ["apps/mobile/app/teams/[id]/review.tsx", /anonymousRow: \{[^}]*borderBottomWidth:/],
  ["apps/mobile/components/TeamDirectoryScreen.tsx", /card: \{[^}]*borderBottomWidth: StyleSheet\.hairlineWidth, borderColor: theme\.border/],
]) assert.match(read(file), pattern, `${file} must retain open rows`);
for (const material of ["system", "clear", "tinted", "solid"]) {
  assert.equal(getEntryTheme(false, false, material).glass.material, material);
  assert.equal(getEntryTheme(true, true, material).background, midnight.background);
}
console.log("PASS: Native theme contract - editorial spacing, contrast, typography and glass tokens.");
