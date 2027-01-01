import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("loading and welcome surfaces show the shared season identity", () => {
  const mark = read("../components/Volume01EntryMark.tsx");
  const loading = read("../components/StartupHomeSkeleton.tsx");
  const welcome = read("../components/HomeWelcomeBanner.tsx");
  const onboarding = read("../components/Onboarding.tsx");
  assert.match(mark, /VOLUME 01 · TIP-OFF/);
  assert.match(mark, /import \{ AppText as Text \} from "\.\/AppText"/);
  assert.match(mark, /fontWeight: "700"/);
  assert.match(mark, /accessibilityLabel="Volume 01 Tip-Off"/);
  assert.doesNotMatch(mark, /router|fetch\(|supabase|useEffect|setTimeout/);
  assert.equal((loading.match(/<Volume01EntryMark /g) ?? []).length, 2);
  const guest = welcome.slice(welcome.indexOf("if (!member && !pending)"), welcome.indexOf("\n  const greeting ="));
  assert.match(guest, /<Volume01EntryMark /);
  assert.match(onboarding, /step === 0 \? <Volume01EntryMark /);
});

test("Volume 01 surfaces use existing font readiness and semantic theme tokens", () => {
  for (const path of ["../components/Volume01HomePreview.tsx", "../components/Volume01Rewards.tsx", "../components/Volume01RewardsExport.tsx", "../components/RoleBundleWorkspace.tsx"]) {
    const source = read(path);
    assert.match(source, /AppText as Text/);
    assert.match(source, /useEntryTheme\(\)/);
  }
  for (const path of ["../../../components/Volume01FrontPage.module.css", "../../../components/Volume01Rewards.module.css", "../../../components/RoleBundleWorkspace.module.css"]) {
    const source = read(path);
    assert.match(source, /var\(--hc-accent-text\)/);
    assert.match(source, /var\(--hc-border\)/);
    assert.match(source, /var\(--hc-focus-ring\)/);
  }
});
