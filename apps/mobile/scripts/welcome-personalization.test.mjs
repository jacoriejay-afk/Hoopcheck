import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
test('welcome personalization is device-scoped and role choice only prefills registration', () => {
  const screen=read('../components/Onboarding.tsx'), lock=read('../components/AppLock.tsx');
  assert.match(screen, /!signedIn && role \? \{ role \}/);
  assert.match(screen, /skip \? \{ onboardingDone: true \}/);
  assert.match(screen, /!ready \|\| preferences\.onboardingDone/);
  assert.match(screen, /theme: appearance, haptics/);
  assert.doesNotMatch(screen, /supabase|auth\.updateUser|appLock:/);
  assert.match(lock, /!needsLock \? <Onboarding key=\{userId \?\? "guest"\} signedIn=\{Boolean\(userId\)\}/);
  for (const role of ['player','fan','coach','agent','scout','manager']) assert.ok(screen.includes('role: "'+role+'"'));
});

test('welcome exposes the shared bundle choices and resolves the selected appearance', () => {
  const screen=read('../components/Onboarding.tsx');
  const picker=read('../src/native/themePreference.ts');
  assert.match(screen, /getPreferredEntryTheme\(appearance, system\)/);
  assert.match(screen, /appearanceChoices.map/);
  for(const name of ['Night Court','Playground','Mixtape','Asphalt · Darker','Asphalt · Alternate']) assert.ok(picker.includes(name),name);
});
