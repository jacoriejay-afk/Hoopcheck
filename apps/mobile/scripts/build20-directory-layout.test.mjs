import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
for(const path of ['../components/TeamDirectoryScreen.tsx','../components/LeagueDirectoryScreen.tsx','../app/coaches.tsx','../app/players.tsx'])test(path+' uses one scroll viewport and keeps search mounted',()=>{
 const src=read(path);
 assert.equal((src.match(/<FlatList\b/g)||[]).length,1);
 assert.match(src,/<FlatList[\s\S]*ListHeaderComponent=\{<>[\s\S]*<Input[\s\S]*ListEmptyComponent=\{/);
 assert.match(src,/ListEmptyComponent=\{[^\n]*loading|ListEmptyComponent=\{[\s\S]*loading \? <Skeleton/);
 assert.match(src,/paddingBottom: 12/);
 assert.match(src,/onEndReached=/);
 assert.match(src,/RefreshControl/);
});
test('directory list navigation is in flow',()=>{
 const src=read('../components/TabBar.tsx');
 assert.match(src,/const overlayDock = orangeDetail \\|\\| \["\/feed", "\/search", "\/reels"\]\.includes\(path\)/);
 assert.match(src,/path !== "\/womens\/leagues"/);
 assert.doesNotMatch(src,/const floating = \[[^\]]*"\/dashboard"/);
});
