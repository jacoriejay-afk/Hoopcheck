import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
test('retired web roster board and research readers are absent',()=>{
 for(const path of ['lib/roster-board.ts','components/TeamRosterSpots.tsx','components/TeamPlayersHistory.tsx'])assert.equal(existsSync(new URL('../'+path,import.meta.url)),false,path);
 for(const path of ['app/teams/[id]/page.tsx','app/womens/[id]/page.tsx'])assert.doesNotMatch(readFileSync(new URL('../'+path,import.meta.url),'utf8'),/\b(TeamRosterSpots|TeamPlayersHistory|parseRosterSpot)\b/);
});
