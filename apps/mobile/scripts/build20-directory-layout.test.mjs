import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
for(const path of ['../components/TeamDirectoryScreen.tsx','../components/LeagueDirectoryScreen.tsx','../app/coaches.tsx','../app/players.tsx'])test(path+' uses one scroll viewport and keeps search mounted',()=>{
 const src=read(path);
 assert.equal((src.match(/<FlashList\b/g)||[]).length,1);
 assert.match(src,/<FlashList[\s\S]*ListHeaderComponent=\{<>[\s\S]*<Input[\s\S]*ListEmptyComponent=\{/);
 assert.match(src,/ListEmptyComponent=\{[^\n]*loading|ListEmptyComponent=\{[\s\S]*loading \? <(?:Skeleton|ContentLoadingPlaceholder)/);
 assert.match(src,/paddingBottom: 12/);
 assert.match(src,/onEndReached=/);
 assert.match(src,/RefreshControl/);
 assert.doesNotMatch(src,/<ScrollView\b|estimatedItemSize/);
 assert.match(src,/keyExtractor=\{item => item.id\}/);
});
test('directory list navigation floats on iOS only with reserved clearance',()=>{
 const src=read('../components/TabBar.tsx');
 assert.match(src,/const floatingHome=Platform\.OS==="ios"&&\["\/dashboard","\/search","\/account","\/messages","\/feed","\/settings","\/appearance","\/account\/attendance","\/account\/personal-attendance","\/teams","\/leagues","\/womens","\/womens\/leagues","\/coaches","\/players","\/connections"\]\.includes\(path\);/); assert.match(src,/floatingHome\?\{position:"absolute" as const/);
 assert.match(src,/paddingBottom: insets.bottom/);
});

test('universal search virtualizes its independently recycled group rows without remounting search controls',()=>{
 const src=read('../app/search.tsx');
 assert.equal((src.match(/<FlashList\b/g)||[]).length,1);
 assert.doesNotMatch(src,/<ScrollView\b|estimatedItemSize/);
 assert.match(src,/getItemType=\{directoryRowType\}/);
 assert.match(src,/keyExtractor=\{directoryRowKey\}/);
 assert.match(src,/ListHeaderComponent=\{<View[^>]*>[\s\S]*<Input/);
 assert.match(src,/searchResultPath\(group.kind, row.id\)/);
 assert.match(src,/group.kind !== "players" \|\| includePlayers/);
});
