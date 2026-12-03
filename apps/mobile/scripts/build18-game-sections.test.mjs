import assert from "node:assert/strict";
import {test} from "node:test";
import {partitionGameSections} from "../src/native/gameSections.ts";
const now=Date.parse("2026-12-01T04:00:00Z");
const game=(id,status,minutes,extra={})=>({id,status,scheduled_at:new Date(now+minutes*60000).toISOString(),started_at:null,score_updated_at:new Date(now-60000).toISOString(),score_source:"primary",...extra});
test("Current games exclude overdue or contradictory provider statuses",()=>{
 const games=[game("past","scheduled",-200),game("final","final",-100),game("future","scheduled",90),game("live","live",-10),game("stale","live",-200,{score_updated_at:new Date(now-7200000).toISOString()}),game("conflicting","final",-20,{period_label:"Q3"}),game("cancelled","cancelled",-100)];
 const before=JSON.stringify(games);
 const buckets=partitionGameSections(games,now,now);
 assert.deepEqual(buckets.current.map(g=>g.id),["live","future"]);
 assert.deepEqual(new Set(buckets.results.map(g=>g.id)),new Set(["final","cancelled"]));
 assert.deepEqual(new Set(buckets.delayed.map(g=>g.id)),new Set(["past","stale","conflicting"]));
 assert.equal(JSON.stringify(games),before);
});
test("An old database check cannot advertise a live game",()=>{
 const buckets=partitionGameSections([game("live","live",-10)],now,now-180000);
 assert.equal(buckets.current.length,0);
 assert.equal(buckets.delayed[0].id,"live");
});
