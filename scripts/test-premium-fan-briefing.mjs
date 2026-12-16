import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { followedTeamBriefing, fanBriefingCopy } from "../lib/game-schedule/fan-briefing.ts";
const now=Date.parse("2026-12-16T12:00:00Z");
const game=(id,scheduled_at,team_id="A",opponent_team_id="B",status="scheduled")=>({id,scheduled_at,team_id,opponent_team_id,status});
test("groups only upcoming followed fixtures in the viewer's calendar",()=>{
 const rows=[
  game("late","2026-12-17T02:00:00Z","A"),
  game("first","2026-12-16T11:00:00Z","A"),
  game("away","2026-12-16T19:00:00Z","C","A"),
  game("away","2026-12-16T19:00:00Z","C","A"),
  game("future","2026-12-24T14:00:00Z","A"),
  game("other","2026-12-18T20:00:00Z","C","D"),
  game("changed","2026-12-18T20:00:00Z","A","B","postponed"),
 ];
 const days=followedTeamBriefing(rows,new Set(["A"]),now,"en","America/New_York");
 assert.equal(days.length,1);
 assert.equal(days[0].label,"Wednesday, Dec 16");
 assert.equal(days[0].count,2);
 assert.equal(days[0].first.id,"away");
 assert.deepEqual(followedTeamBriefing(rows,new Set(),now,"en","America/New_York"),[]);
});
test("web and mobile keep a separate flag and require verified Fan Premium plus follows",()=>{
 const web=readFileSync(new URL("../app/live-games/page.tsx",import.meta.url),"utf8");
 const native=readFileSync(new URL("../apps/mobile/app/fan-live.tsx",import.meta.url),"utf8");
 assert.match(web,/NEXT_PUBLIC_HOOPCHECK_PREMIUM_FAN_BRIEFING !== "true"/);
 assert.match(web,/briefingOwner !== userId/);
 assert.match(web,/profile\?\.account_type==="fan"&&entitlements\.tier==="premium"/);
 assert.match(native,/EXPO_PUBLIC_HOOPCHECK_PREMIUM_FAN_BRIEFING!=="true"/);
 assert.match(native,/account\?\.user\.accountType!=="fan"\|\|account\.tier!=="premium"/);
 assert.match(native,/!followedState\?\.ids.*scheduleFailure===scope/);
 assert.match(fanBriefingCopy("en")[0],/Your teams/);
 assert.notEqual(fanBriefingCopy("ar")[0],fanBriefingCopy("en")[0]);
});
