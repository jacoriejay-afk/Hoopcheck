import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {gameSchedulePublished,showPublicScheduleLink} from "../../../lib/game-schedule/release.ts";
import {defaultCourtActions,normalizeCourtActions} from "../src/native/myCourtActions.ts";

const root=path=>readFileSync(new URL("../../../"+path,import.meta.url),"utf8");

test("public Game Schedule is paused without affecting teams, club group, or attendance links",()=>{
 assert.equal(gameSchedulePublished,false);
 for(const href of ["/live-games","/live-games?side=womens","/fan-live","/fan-live?gameId=x","/fan-live/room/x#chat"])assert.equal(showPublicScheduleLink(href),false,href);
 for(const href of ["/teams","/team-hub","/team-hub/groups","/account/attendance","/feed","/fan-lives"])assert.equal(showPublicScheduleLink(href),true,href);
 const features={feed:true,hoopgroups:true};
 const saved=["live","teams","chat"];
 assert.deepEqual(normalizeCourtActions(saved,"fan",features),["teams","chat"]);
 assert.deepEqual(saved,["live","teams","chat"]);
 assert.ok(!defaultCourtActions("fan",features).includes("live"));
});

test("web and native old links stop before mounting or loading schedule sections",()=>{
 for(const path of ["app/live-games/layout.tsx","app/fan-live/layout.tsx"]){
  const code=root(path);assert.match(code,/index:\s*false/);assert.match(code,/if\(!gameSchedulePublished\)redirect\("\/directory"\)/);
 }
 assert.match(root("apps/mobile/app/fan-live.tsx"),/gameSchedulePublished\?<PublishedLiveGames\/>:<Redirect href="\/" \/>/);
 assert.match(root("apps/mobile/components/EntitySchedule.tsx"),/return gameSchedulePublished \? <PublishedEntitySchedule/);
 assert.match(root("apps/mobile/components/HomeCourtside.tsx"),/const gameAccess=nativeRawCapabilityAllowed\("first-party-api"\)&&gameSchedulePublished&&Boolean/);
 assert.match(root("app/dashboard/page.tsx"),/if \(gameSchedulePublished && entitlements.canUseLiveGameHub/);
 assert.match(root("lib/hoopfeed-organization.ts"),/gameSchedulePublished && leagueIds.length \? supabase.from\("fan_live_games"\)/);
 const attendance=root("apps/mobile/app/account/attendance.tsx");
 assert.match(attendance,/gameSchedulePublished \? \(allowed\?<Button secondary onPress=\{\(\)=>router.push\("\/fan-live"\)\}/);
 assert.match(attendance,/ArenaSelfAttendance[^\n]*historyOnly/);
 assert.match(root("app/sitemap.ts"),/gameSchedulePublished\?\[entry\("\/live-games", 0.8\)\]/);
});
