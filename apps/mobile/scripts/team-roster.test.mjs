import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {summarizeCareer} from '../src/native/careerSummary.ts';
test('career summaries count distinct returned records without inferring seasons or performance averages',()=>{
 const row={id:'1',team_name:' Club ',country:'Spain',seasons:'2025–26'};
 assert.deepEqual(summarizeCareer([row,row,{id:'2',team_name:'club',country:'SPAIN',seasons:'2026–27'}]),{stops:2,teams:1,countries:1});
 assert.deepEqual(summarizeCareer([]),{stops:0,teams:0,countries:0});
});
test('retired roster readers and UI cannot be bundled',()=>{
 for(const file of ['../src/native/teamRoster.ts','../src/native/womensLinkedPlayers.ts','../src/native/linkedRosterProjection.ts','../components/TeamRoster.tsx','../components/WomensLinkedPlayers.tsx'])assert.equal(existsSync(new URL(file,import.meta.url)),false,file);
 for(const file of ['../app/teams/[id].tsx','../app/womens/[id].tsx'])assert.doesNotMatch(readFileSync(new URL(file,import.meta.url),'utf8'),/\b(TeamRoster|WomensLinkedPlayers|readTeamRoster|readWomensLinkedPlayers)\b/);
});
