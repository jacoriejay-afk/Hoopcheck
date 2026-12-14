import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { followsFixture, scheduleLabels, scheduleFacetCounts, schedulePastDay, scheduleSearchKey } from "../../../lib/game-schedule/browse.ts";
test("followed fixture can match home or away without guessing unresolved opponents",()=>{
 const game={team_id:"club-1",opponent_team_id:"club-2"};
 assert.equal(followsFixture(game,new Set(["club-1"])),true);
 assert.equal(followsFixture(game,new Set(["club-2"])),true);
 assert.equal(followsFixture({...game,opponent_team_id:null},new Set(["club-2"])),false);
});
test("country scoped league counts do not advertise unavailable combinations",()=>{
 const rows=[scheduleLabels({country:" France ",league_name:"Pro A"}),scheduleLabels({}, {country:"Poland",league_name:"Pro A"}),scheduleLabels({country:"France",league_name:"Cup"}),scheduleLabels({})];
 assert.deepEqual(scheduleFacetCounts(rows,"France","fr"),{countries:[["France",2],["Poland",1]],leagues:[["Cup",1],["Pro A",1]]});
 assert.deepEqual(scheduleFacetCounts(rows,"","en").leagues,[["Pro A",2],["Cup",1]]);
 assert.equal(scheduleSearchKey("  ÀŠVEL ","fr"),"asvel");
});
test("past fixtures use real viewer-local dates across DST and midnight",()=>{
 const tz=process.env.TZ;
 try {
  process.env.TZ="America/New_York";
  const first="2026-03-08T04:55:00Z",second="2026-03-08T05:05:00Z";
  assert.match(schedulePastDay(first,"en-US"),/Mar 7/);
  assert.match(schedulePastDay(second,"en-US"),/Mar 8/);
  assert.notEqual(schedulePastDay(second,"ar"),schedulePastDay(second,"en-US"));
  assert.equal(schedulePastDay("invalid","en-US"),"");
 }finally {if(tz===undefined)delete process.env.TZ;else process.env.TZ=tz;}
});
test("web and native show failed followed lookup separately from no fixtures",()=>{
 const read=path=>readFileSync(new URL(path,import.meta.url),"utf8");
 const web=read("../../../app/live-games/page.tsx"),mobile=read("../app/fan-live.tsx"),fixture=read("../components/Scoreboard.tsx");
 assert.match(web,/filter==="past" \? schedulePastDay/);
 assert.match(web,/followsResult.error\|\|follows.length>=500\?null/);
 assert.match(mobile,/result.count!==result.data.length/);
 assert.match(mobile,/after.data.session.access_token!==session.access_token/);
 assert.match(mobile,/No upcoming games for your followed teams/);
 assert.match(fixture,/toLocaleString\(language,[^\n]*timeZoneName:"short"/);
});
