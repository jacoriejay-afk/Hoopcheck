import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");

// Stub the platform imports of apps/mobile/src/theme.ts so the pure theme
// factory can run under node, mirroring scripts/test-live-game-status.mjs.
const stub = source => "data:text/javascript;base64," + Buffer.from(source).toString("base64");
const reactStub = stub("export const useSyncExternalStore = (subscribe, getSnapshot) => getSnapshot();");
const prefStub = stub("export const getThemePreference = () => 'light'; export const getGlassPreference = () => 'system'; export const getServerGlassPreference = () => 'system'; export const getServerThemePreference = () => 'light'; export const subscribeThemePreference = () => () => {}; export const themeIsDark = () => false;");
const compile = source => ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
}).outputText;
const paletteStub = stub(compile(read("apps/mobile/src/native/tipOffPalette.ts")));
const themeSource = read("apps/mobile/src/theme.ts");
async function forPlatform(platform) {
  const rnStub = stub(`export const Platform = { OS: '${platform}', select: choices => choices['${platform}'] ?? choices.default }; export const StyleSheet = { hairlineWidth: 1 };`);
  return import(stub(compile(themeSource)
    .replace(/from\s*"react"/, `from "${reactStub}"`)
    .replace(/from\s*"react-native"/, `from "${rnStub}"`)
    .replace(/from\s*"\.\/native\/themePreference"/, `from "${prefStub}"`)
    .replace(/from\s*"\.\/native\/tipOffPalette"/, `from "${paletteStub}"`)));
}
const luma = hex => Array.from(hex.matchAll(/[0-9a-f]{2}/gi)).map(([v]) => parseInt(v, 16) / 255)
  .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
  .reduce((sum, v, i) => sum + v * [.2126, .7152, .0722][i], 0);
const contrast = (a,b) => (Math.max(luma(a),luma(b))+.05)/(Math.min(luma(a),luma(b))+.05);

for (const [platform, lightCanvas, darkCanvas, radius, control] of [
  ["ios", "#FBF8F4", "#14161C", 17, 22],
  ["android", "#FFF9F6", "#191419", 20, 14],
]) {
  const { getEntryTheme, tokens } = await forPlatform(platform);
  const light = getEntryTheme(false), dark = getEntryTheme(true);
  assert.deepEqual(Object.keys(light).sort(), Object.keys(dark).sort(), `${platform} theme keys must match`);
  assert.deepEqual([light.background,dark.background],[lightCanvas,darkCanvas]);
  assert.deepEqual([light.dark,dark.dark],[false,true]);
  for (const theme of [light,dark]) {
    assert.equal(theme.radius.card,radius);
    assert.equal(theme.radius.hero,radius);
    assert.equal(theme.radius.control,control);
    assert.equal(theme.radius.pill,999);
    assert.equal(theme.cardRadius,theme.radius.card);
    assert.equal(theme.rule,1);
    assert.equal(theme.accent,"#FF5A1F");
    assert.equal(theme.button,tokens.brand.orange);
    assert.ok(theme.glassTint);
    assert.ok(contrast(theme.button,theme.onButton)>=4.5);
    for (const front of [theme.foreground,theme.accentText,theme.muted]) {
      for (const back of [theme.background,theme.surface,theme.chrome.gradient[0]]) {
        assert.ok(contrast(front,back)>=4.5,`${platform} contrast ${front} on ${back}`);
      }
    }
  }
  assert.equal(tokens.type.display.fontFamily,"HoopCheckDisplay");
  for (const material of ["system","clear","tinted","solid"]) {
    assert.equal(getEntryTheme(false,material).glass.material,material);
    assert.equal(getEntryTheme(true,material).background,darkCanvas);
  }
}
for (const legacy of ["#182B43", "#EAF1FC", "#FF6A00", "#FF5500", "#AF4218", "#F5F7FA", "#131B2B", "#526275", "#D2DAE5"]) {
  assert.ok(!themeSource.includes(legacy), `theme.ts must not contain obsolete accent ${legacy}`);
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
console.log("PASS: Tip-Off theme contract for iOS and Android, contrast, typography and glass tokens.");
