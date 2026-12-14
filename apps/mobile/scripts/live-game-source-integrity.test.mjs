import test from 'node:test';
import assert from 'node:assert/strict';
import {gameDisplayState,nativeScoreDisplay} from '../src/native/gameFreshness.ts';
import {partitionGameSections} from '../src/native/gameSections.ts';
const now=Date.parse('2026-12-05T08:00:00Z');
const game=(changes={})=>({id:'fixture',status:'live',scheduled_at:new Date(now-3600000).toISOString(),started_at:null,score_updated_at:new Date(now-60000).toISOString(),score_source:'primary',provider_source:'api-sports-basketball',period_label:'Q2',home_score:72,away_score:69,...changes});
for(const source of ['unknown','', 'PRIMARY', 'other-provider'])test(`unrecognized score source ${JSON.stringify(source)} never counts as live`,()=>{
 const row=game({score_source:source});assert.ok(nativeScoreDisplay(row,now).warning);assert.equal(gameDisplayState(row,now,now).kind,'awaiting');assert.equal(gameDisplayState(row,now,now).isLive,false);
});
for(const [label,changes] of [['missing home',{home_score:null}],['missing away',{away_score:null}],['negative',{home_score:-1}],['fractional',{away_score:2.5}],['non-numeric',{home_score:'72'}]])test(`backup score ${label} cannot certify live status`,()=>{
 const row=game({score_source:'balldontlie-nba',...changes});assert.ok(nativeScoreDisplay(row,now).warning);assert.equal(gameDisplayState(row,now,now).kind,'awaiting');
});
test('untrusted source is in delayed, not current, partition',()=>{const row=game({score_source:'unknown'});const buckets=partitionGameSections([row],now,now);assert.deepEqual(buckets.current,[]);assert.deepEqual(buckets.delayed,[row]);});
test('fresh valid primary and legacy receipts retain existing live display',()=>{for(const source of ['primary',null,undefined])assert.equal(gameDisplayState(game({score_source:source}),now,now).isLive,true);});
test('valid backup pair remains live without certifying primary period',()=>{const row=game({score_source:'balldontlie-nba'});assert.equal(gameDisplayState(row,now,now).isLive,true);assert.equal(nativeScoreDisplay(row,now).showPeriod,false);});
test('expired and future backup receipts remain delayed',()=>{for(const age of [300001,-1])assert.equal(gameDisplayState(game({score_source:'balldontlie-nba',score_updated_at:new Date(now-age).toISOString()}),now,now).kind,'awaiting');});
test('final and cancelled provider statuses unchanged',()=>{assert.equal(gameDisplayState(game({status:'final',period_label:'FT'}),now,now).kind,'final');assert.equal(gameDisplayState(game({status:'cancelled'}),now,now).kind,'cancelled');});
