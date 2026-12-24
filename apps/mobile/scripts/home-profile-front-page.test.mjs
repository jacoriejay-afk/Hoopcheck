import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {frontPageBottomPadding,usesFloatingMainDock,mainDockScrollClearance} from "../src/native/mainDock.ts";
const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
test("Only known scroll surfaces draw below the iOS dock and reserve bottom clearance",()=>{
  for(const inset of [0,21,34]){assert.equal(frontPageBottomPadding("web",inset),89+inset);assert.equal(frontPageBottomPadding("ios",inset),16);for(const path of ["/dashboard","/account"]){assert.equal(frontPageBottomPadding("ios",inset,path),89+inset);assert.equal(usesFloatingMainDock(path,"ios"),true);}}
  assert.ok(mainDockScrollClearance>=73);
  for(const path of ["/feed","/search"])assert.equal(usesFloatingMainDock(path,"ios"),true);
  for(const path of ["/messages","/account/creator-studio","/teams/example","/reels","/settings"])assert.equal(usesFloatingMainDock(path,"ios"),false);
  assert.equal(frontPageBottomPadding("ios",34,"/account/creator-studio"),16);
  assert.equal(frontPageBottomPadding("android",24),16);
  assert.match(read("../app/dashboard.tsx"),/paddingBottom:frontPageBottomPadding\(Platform.OS,insets.bottom,"\/(?:dashboard|account)"\)/);
  assert.match(read("../app/account.tsx"),/paddingBottom:frontPageBottomPadding\(Platform.OS,insets.bottom,"\/(?:dashboard|account)"\)/);
});
test("Home fixtures and My Teams stay on real followed rows; one team occupies full width",()=>{
  const source=read("../components/HomeCourtside.tsx");
  assert.ok(source.indexOf('title="The Brief"')<source.indexOf('title="From HoopFeed"'));
  assert.match(source,/const teamsRail=<View[^\n]+testID="home-my-teams"/);
  const verifiedReturn=source.slice(source.indexOf('return <View style={{gap:12,marginBottom:8}}>'));
  assert.ok(verifiedReturn.indexOf('title="From HoopFeed"')>=0&&verifiedReturn.indexOf('title="From HoopFeed"')<verifiedReturn.indexOf("{teamsRail}"));
  assert.match(source,/get_public_follow_list/);
  assert.match(source,/followed\.has\(game\.team_id\)/);
  assert.match(source,/game\.opponent_team_id===team\.target_id/);
  assert.match(source,/fixtureScheduleState\(game,clockMs\)\.upcoming/);
  assert.match(source,/followTeams\.length===1\?"100%":cardWidth/);
  assert.match(source,/snapToInterval=\{cardWidth\+t\.spacing\.sm\}/);
  assert.match(source,/cta=\{feedAccess\?"Open HoopFeed":undefined\}/);
});
test("Admin entry moves to Settings; same-owner AAL2 and server admin role are both required",()=>{
  const profile=read("../app/account.tsx"), settings=read("../app/settings.tsx"), admin=read("../components/AdminDiscovery.tsx");
  assert.doesNotMatch(profile,/AdminDiscoveryEntry|Refresh account/);
  assert.match(profile,/<OrangeIdentityHeader includeTopInset floating=\{floatingHeader\} onHeight=\{height=>[\s\S]*testID="account-open-settings"/);
  assert.match(profile,/<RefreshControl/);
  assert.match(settings,/<AdminDiscoveryEntry\s*\/>/);
  assert.match(admin,/useStaffAccess\(true\)/);
  assert.match(admin,/if\(adminOnly&&\(admin\?\.error\|\|admin\?\.data!=="admin"\)\)return null/);
  assert.match(admin,/before\.assurance\.level!=="aal2"/);
  assert.match(admin,/latest\.data\.session\.access_token!==before\.token/);
});
