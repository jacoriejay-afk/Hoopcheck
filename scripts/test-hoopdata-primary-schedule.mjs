import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import ts from "typescript";
const file=readFileSync(new URL("../lib/live-score-schedule.ts",import.meta.url),"utf8"),m={exports:{}};
new Function("exports",ts.transpileModule(file,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m.exports);
test("primary schedule-only rotation covers all 30 dates without score polling",()=>{
 const offsets=new Set();
 for(let day=0;day<7;day++)for(let hour=0;hour<24;hour++){
  const now=new Date(Date.UTC(2026,11,14+day,hour));
  const job=m.exports.selectScheduleOnlyDay(now);assert.ok(job.dayOffset>=0&&job.dayOffset<=29);offsets.add(job.dayOffset);
 }
 assert.equal(offsets.size,30);
});
test("primary and secondary use the same table lock and preserve score history",()=>{
 const sql=readFileSync(new URL("../supabase/candidates/hoopdata_primary_schedule_review_only.sql",import.meta.url),"utf8");
 const route=readFileSync(new URL("../app/api/cron/live-basketball/route.ts",import.meta.url),"utf8");
 assert.match(sql,/LOCK TABLE public\.fan_live_games IN SHARE ROW EXCLUSIVE MODE/);
 assert.match(sql,/old\.home_score IS NOT NULL OR old\.away_score IS NOT NULL/);
 assert.match(route,/scheduleOnly !== scheduleRequest/);
 assert.match(route,/hoopdata_commit_primary_schedule/);
 assert.match(route,/scoreWrites:false/);
});

test("manual fixture-only recovery accepts exact Baku dates and rejects dates outside the quota horizon",()=>{
 const now=new Date("2026-12-31T20:01:00Z");
 assert.deepEqual(m.exports.selectUpcomingScheduleDay("2027-01-01",now),{date:"2027-01-01",dayOffset:0});
 assert.deepEqual(m.exports.selectUpcomingScheduleDay("2027-01-30",now),{date:"2027-01-30",dayOffset:29});
 for(const date of ["2026-12-31","2027-01-31","2027-02-30","2027-1-1","","2027-01-01T00:00:00Z"])
  assert.equal(m.exports.selectUpcomingScheduleDay(date,now),null);
 const route=readFileSync(new URL("../app/api/cron/live-basketball/route.ts",import.meta.url),"utf8");
 const workflow=readFileSync(new URL("../.github/workflows/primary-basketball-schedule.yml",import.meta.url),"utf8");
 assert.ok(route.includes('params.getAll("fixture_date")'));
 assert.ok(route.includes('requestedFixtureDates.length === 1'));
 assert.ok(route.includes('!scheduleOnly || !explicitFixtureDay'));
 assert.ok(route.includes('scheduleOnly && !quotaGuard'));
 assert.ok(workflow.includes('.fixtureDate == $requested'));
 assert.ok(workflow.includes('scoreWrites == false'));
 assert.ok(workflow.includes('No mapped fixtures committed'));
});
