import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const source=path=>readFileSync(new URL(path,import.meta.url),"utf8");
const home=source("../components/HomeCourtside.tsx");
const preferences=source("../src/native/preferences.tsx");
const layout=source("../app/_layout.tsx");
test("initial Home reserves feed and court without exposing unverified gated controls",()=>{
 const pending=home.slice(home.indexOf('testID="home-court-placeholder"'),home.indexOf('if(!account&&safeTeams!==null)'));
 assert.ok(pending.indexOf('Loading HoopFeed preview')<pending.indexOf('{teamsRail}'));
 assert.ok(pending.indexOf('{teamsRail}')<pending.indexOf('<MyCourtActionSlots'));
 assert.doesNotMatch(pending,/onPress=|<MyCourtActions |account\.user/);
 assert.match(home,/if\(!uid\)setSnapshot\(null\)/);
});
test("optional crest starts alongside primary reads and late delivery needs exact owner/token recheck",()=>{
 assert.ok(home.indexOf("const artworkRead=teamsRead.then")<home.indexOf("const [teams,gameData,postData] = await Promise.all"));
 assert.ok(home.indexOf("const committedLogos=earlyLogos")<home.indexOf("finishRefresh();\n        // If the crests"));
 assert.match(home,/artworkSession\.data\.session\?\.user\.id!==uid\|\|artworkSession\.data\.session\?\.access_token!==token/);
});
test("persisted appearance publishes before preference readiness, keeping bounded splash recovery",()=>{
 assert.ok(preferences.indexOf("setThemePreference(next.theme)")<preferences.indexOf("setPreferences(next); setReady(true)"));
 assert.match(layout,/!appearanceReady && !appearanceError/);
 assert.match(layout,/<DevicePreferences><TipOffChromeClock><RootLayout \/>/);
 assert.match(layout,/startSplashHandoff\(/);
});
