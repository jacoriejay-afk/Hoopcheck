import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

import { devicePrivacyText } from "../../../lib/mobile-copy/device-privacy-copy.ts";

const account = readFileSync(new URL("../app/account.tsx", import.meta.url), "utf8");
const settings = readFileSync(new URL("../app/settings.tsx", import.meta.url), "utf8");

test("account has an accessible Settings entry before the account-loading branch", () => {
  const header = account.indexOf('testID="account-open-settings"');
  assert.ok(header >= 0 && header < account.indexOf('{loading&&!account?'));
  assert.match(account, /accessibilityLabel=\{nativeNavigationText\(language,"Settings"\)\} testID="account-open-settings" onPress=\{\(\)=>router\.push\("\/settings"\)\}/);
});

test("settings prioritizes account navigation; Profile workspaces require verified HQ grants", () => {
  const membership=settings.indexOf('nativeText(language,"membership")');
  const device=settings.indexOf('nativeText(language,"device")');
  assert.ok(membership>=0 && device>membership);
  assert.match(settings, /useNativeAccount\(\)/);
  const account=readFileSync(new URL("../app/account.tsx",import.meta.url),"utf8");
  assert.match(account, /account\.workspaces\?\.owner \? <AccountRow[^\n]*"Owner HQ"[^\n]*"\/account\/owner-hq"/);
  assert.match(account, /account\.workspaces\?\.ambassador \? <AccountRow[^\n]*"Ambassador HQ"[^\n]*"\/account\/ambassador-hq"/);
  assert.doesNotMatch(settings, /\/account\/(owner-hq|ambassador-hq|creator-studio|highlight-camera)/);
  assert.match(settings, /!account && !accountLoading && accountError/);
  assert.match(settings, /onPress=\{retryAccount\}/);
});

test("settings retains appearance, account lock, haptics and public cache controls", () => {
  for (const control of ["appearanceChoices", "themeChoiceLabel", "AlternateIcons"]) assert.ok(settings.includes(control), control);
  for (const [key, english] of [["appLock", "Device app lock"], ["haptics", "Haptics"], ["clearCache", "Clear cached directory data"]]) {
    assert.ok(settings.includes('accessibilityLabel={devicePrivacyText(language, "' + key + '")}'), key);
    assert.equal(devicePrivacyText("en", key), english);
    assert.notEqual(devicePrivacyText("ar", key), english);
  }
});

test("Profile surfaces existing destinations without granting access to held tools", () => {
  const account=readFileSync(new URL("../app/account.tsx",import.meta.url),"utf8");
  assert.match(account,/PLAYER_MARKET_NAVIGATION_ACCEPTED && marketRole\(accountType\) && nativeMarketAvailability\(\) === "ready"/);
  assert.match(account,/canUseMarket \? <AccountRow[^\n]*"\/player-market"/);
  assert.match(account,/account\?\.features\.canReadHoopFeed && nativeCuratedReelsEnabled/);
  assert.match(account,/canWatchReels \? <AccountRow[^\n]*"\/reels"/);
  assert.match(account,/canUseAttendance \? <AccountRow[^\n]*"\/account\/attendance"/);
  assert.match(account,/agentWorkspace \? <><AccountRow[^\n]*"\/account\/agents-hq"/);
  assert.match(account,/canManageClub \? <AccountRow[^\n]*"\/account\/team-hq-staff"/);
  assert.match(account,/canSetUpArena \? <AccountRow[^\n]*"\/account\/arena-club-setup"/);
  assert.match(account,/accountType === "player" && nativeReelSubmissionsEnabled \? <AccountRow[^\n]*"\/account\/creator-studio"[^ \n]*,params:\{section:"reels"\}/);
});
