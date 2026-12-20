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
  const accountSection=settings.indexOf('group(settingsSectionTitle(language,"account")');
  const membership=settings.indexOf('ft("Manage membership")');
  const device=settings.indexOf('devicePrivacyText(language, "haptics")',membership);
  assert.ok(accountSection>=0 && membership>accountSection && device>membership);
  assert.match(settings, /useNativeAccount\(\)/);
  const account=readFileSync(new URL("../app/account.tsx",import.meta.url),"utf8");
  assert.match(account, /account\.workspaces\?\.owner \? <AccountRow[^\n]*"Owner HQ"[^\n]*"\/account\/owner-hq"/);
  assert.match(account, /account\.workspaces\?\.ambassador \? <AccountRow[^\n]*"Ambassador HQ"[^\n]*"\/account\/ambassador-hq"/);
  assert.doesNotMatch(settings, /\/account\/(owner-hq|ambassador-hq|creator-studio|highlight-camera)/);
  assert.match(settings, /!account && !accountLoading && accountError/);
  assert.match(settings, /onPress=\{retryAccount\}/);
});

test("settings retains appearance, account lock, haptics and public cache controls", () => {
  for (const control of ["TipOffModePicker", "AlternateIcons"]) assert.ok(settings.includes(control), control);
  for (const [key, english] of [["appLock", "Device app lock"], ["haptics", "Haptics"], ["clearCache", "Clear cached directory data"]]) {
    assert.ok(settings.includes('accessibilityLabel={devicePrivacyText(language, "' + key + '")}'), key);
    assert.equal(devicePrivacyText("en", key), english);
    assert.notEqual(devicePrivacyText("ar", key), english);
  }
});

test("Profile surfaces existing destinations without granting access to held tools", () => {
  const account=readFileSync(new URL("../app/account.tsx",import.meta.url),"utf8");
  assert.match(account,/PLAYER_MARKET_NAVIGATION_ACCEPTED && marketRole\(accountType\)/);
  assert.match(account,/nativeMarketAvailability\(\)==="ready"\?"Premium":"Not available in this build"/);
  const market=readFileSync(new URL("../app/player-market.tsx",import.meta.url),"utf8");
  assert.match(market,/availability==="held"\)return <MarketStatus/);
  assert.match(market,/return <MarketAccount\/>/);
  assert.match(account,/canUseMarket \? <AccountRow[^\n]*"\/player-market"/);
  assert.match(account,/const canWatchReels = Boolean\(account\?\.features\.canReadHoopFeed\)/);
  assert.match(account,/nativeCuratedReelsEnabled\?undefined:"Not available in this build"/);
  const reels=readFileSync(new URL("../app/reels.tsx",import.meta.url),"utf8");
  assert.match(reels,/return nativeCuratedReelsEnabled\s*\? <FeedScreen[\s\S]*?: <ReelsUnavailable \/>/);
  assert.match(account,/canWatchReels \? <AccountRow[^\n]*"\/reels"/);
  assert.match(account,/canUseAttendance \? <AccountRow[^\n]*"\/account\/attendance"/);
  assert.match(account,/agentWorkspace \? <><AccountRow[^\n]*"\/account\/agents-hq"/);
  assert.match(account,/canManageClub \? <AccountRow[^\n]*"\/account\/team-hq-staff"/);
  assert.match(account,/canSetUpArena \? <AccountRow[^\n]*"\/account\/arena-club-setup"/);
  assert.match(account,/accountType === "player" && nativeReelSubmissionsEnabled \? <AccountRow[^\n]*"\/account\/creator-studio"[^ \n]*,params:\{section:"reels"\}/);
});


test("production enables the existing Premium Market, Reels and eligible community photo Story entry points without opening other release channels",()=>{
  const eas=JSON.parse(readFileSync(new URL("../eas.json",import.meta.url),"utf8"));
  const transport=readFileSync(new URL("../src/native/playerMarketTransport.ts",import.meta.url),"utf8");
  const access=readFileSync(new URL("../src/native/playerMarketAccess.ts",import.meta.url),"utf8");
  assert.equal(eas.build.production.env.EXPO_PUBLIC_HOOPCHECK_PLAYER_MARKET_ENABLED,"true");
  assert.equal(eas.build.production.env.EXPO_PUBLIC_HOOPCHECK_PHOTO_STORIES_ENABLED,"true");
  assert.equal(eas.build.production.env.EXPO_PUBLIC_HOOPCHECK_COMMUNITY_PHOTO_STORIES_ENABLED,"true");
  for(const key of ["EXPO_PUBLIC_HOOPCHECK_REEL_SUBMISSIONS_ENABLED","EXPO_PUBLIC_HOOPCHECK_CURATED_REELS_ENABLED"]){
    assert.equal(eas.build.production.env[key],"true");
    for(const profile of ["development","preview","build25-private-ios","build25-private-android"]){
      assert.notEqual(eas.build[profile].env?.[key],"true");
    }
  }
  for(const profile of ["development","preview","build25-private-ios","build25-private-android"]){
    assert.notEqual(eas.build[profile].env?.EXPO_PUBLIC_HOOPCHECK_PLAYER_MARKET_ENABLED,"true");
    assert.notEqual(eas.build[profile].env?.EXPO_PUBLIC_HOOPCHECK_PHOTO_STORIES_ENABLED,"true");
    assert.notEqual(eas.build[profile].env?.EXPO_PUBLIC_HOOPCHECK_COMMUNITY_PHOTO_STORIES_ENABLED,"true");
  }
  assert.match(transport,/MARKET_CLIENT_ACCEPTED:boolean=process.env.EXPO_PUBLIC_HOOPCHECK_PLAYER_MARKET_ENABLED==="true"/);
  assert.match(access,/hasActiveMarketPremium\(membership.data\) \? \{kind:"eligible"/);
});
