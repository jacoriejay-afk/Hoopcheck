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
test('directory and native main lists retain in-flow navigation; web keeps the floating dock',()=>{
 const src=read('../components/TabBar.tsx');
 assert.match(src,/const floating=usesFloatingMainDock\(path,Platform.OS\)/); assert.match(src,/floating\?\{position:"absolute",bottom:0/);
 const dock=read("../src/native/mainDock.ts");
 assert.match(dock,/platform === "web" && \["\/dashboard","\/search","\/feed","\/account"\]\.includes\(path\)/);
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
