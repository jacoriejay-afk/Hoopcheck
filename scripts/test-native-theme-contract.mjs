import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");

// Stub the platform imports of apps/mobile/src/theme.ts so the pure theme
// factory can run under node, mirroring scripts/test-live-game-status.mjs.
const stub = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const reactStub = stub("export const useSyncExternalStore = (subscribe, getSnapshot) => getSnapshot();");
const rnStub = stub("export const Platform = { OS: 'ios', select: choices => choices.ios ?? choices.default }; export const useColorScheme = () => 'light';");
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

// (b) Decision 18 (owner, Dec 10 2026): canonical card radius is 16px; the
// native scale matches the web rungs (control 12 / card 16 / hero 20).
for (const [name, theme] of [["light", light], ["dark", dark], ["midnight", midnight]]) {
  assert.equal(theme.radius.card, 16, `${name} card radius must be 16 (Decision 18)`);
  assert.equal(theme.radius.control, 12, `${name} control radius must be 12`);
  assert.equal(theme.radius.hero, 20, `${name} hero radius must be 20`);
  assert.equal(theme.radius.pill, 999, `${name} pill radius must be 999`);
  assert.equal(theme.cardRadius, 16, `${name} cardRadius alias must be 16`);
}

// (c) Canonical orange #FF5A1F is the accent fill in light and dark (F-1/F-4);
// accentSoft #FF9A63 is the one canonical soft orange (F-6).
assert.equal(light.accent, "#FF5A1F", "light accent fill must be canonical #FF5A1F");
assert.equal(dark.accent, "#FF5A1F", "dark accent fill must be canonical #FF5A1F");
assert.equal(tokens.brand.orange, "#FF5A1F");
for (const theme of [light, dark, midnight]) assert.equal(theme.accentSoft, "#FF9A63", "accentSoft is the one canonical soft orange");
assert.equal(light.accentText, "#B83E14", "light accentText mirrors web --hc-accent-text");

// (d) Page/surface palettes match the web token system (F-4/F-5).
assert.equal(dark.background, "#0A0A0A", "dark background is brand black #0A0A0A");
assert.equal(light.background, "#F4F4F1", "light background matches the web light page token");
assert.equal(midnight.background, "#000000", "midnight stays deeper than dark");
assert.equal(light.foreground, "#171717");
assert.equal(light.muted, "#535353");
assert.equal(light.border, "#D2D2CC");

// (e) Glass tint is a theme token in every variant and navy-free (F-7).
for (const theme of [light, dark, midnight]) assert.ok(theme.glassTint, "glassTint token must exist in every theme");
const themeSource = read("apps/mobile/src/theme.ts");
for (const legacy of ["#182B43", "#EAF1FC", "#FF6A00", "#FF5500", "#AF4218", "#F5F7FA", "#131B2B", "#526275", "#D2DAE5"]) {
  assert.ok(!themeSource.includes(legacy), `theme.ts must not contain legacy value ${legacy}`);
}

// F-2 regression guard: the sign-in screen carries no hard-coded hex colors.
const signIn = read("apps/mobile/app/sign-in.tsx");
assert.doesNotMatch(signIn, /#[0-9A-Fa-f]{6}/, "sign-in.tsx must use theme tokens, not hard-coded hex colors");

// (f) Decision 18 guard: the directory and review card components consume the
// card token, not the pre-decision 12px card literal (release-readiness
// closure, screen-by-screen radius review).
for (const [file, style] of [
  ["apps/mobile/app/coaches.tsx", "card"],
  ["apps/mobile/components/LeagueDirectoryScreen.tsx", "card"],
  ["apps/mobile/app/teams/[id]/review.tsx", "anonymousRow"],
]) {
  const pattern = new RegExp(style + ": \\{[^}]*borderRadius: theme\\.radius\\.card");
  assert.match(read(file), pattern, `${file} ${style} must use theme.radius.card (Decision 18)`);
}

// TeamDirectoryScreen intentionally uses continuous rows, not individually rounded cards.
assert.match(read("apps/mobile/components/TeamDirectoryScreen.tsx"), /card: \{[^}]*borderWidth: 1, borderColor: theme\.border, borderStartWidth: 3, borderStartColor: theme\.accent, borderRadius: 12/);
for (const material of ["system", "clear", "tinted", "solid"]) {
  assert.equal(getEntryTheme(false, false, material).glass.material, material);
  assert.equal(getEntryTheme(true, true, material).background, midnight.background);
}
console.log("PASS: Native theme contract - Decision 18 radius, canonical orange, web-aligned palettes, glass tint tokens.");
