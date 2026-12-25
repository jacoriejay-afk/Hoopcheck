import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
const src=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");

test("content placeholder shapes use one UI opacity value and never invent numbers",()=>{
 const component=src("components/ContentLoadingPlaceholder.tsx");
 assert.match(component,/const opacity=useSharedValue\(1\)/);
 assert.match(component,/useAnimatedStyle\(\(\)=>\(\{opacity:opacity.get\(\)\}\)\)/);
 assert.match(component,/if\(reduced\|\|!active\)return/);
 assert.match(component,/motion\.skeletonDelay/);
 assert.match(component,/clearTimeout\(start\);cancelAnimation\(opacity\)/);
 assert.match(component,/accessibilityState=\{\{busy:true\}\}/);
 assert.match(component,/importantForAccessibility="no-hide-descendants"/);
 assert.doesNotMatch(component,/Math.random|<Text|% completed|useState|Animated\.Text/);
});

test("visible skeletons replace only existing initial loading branches",()=>{
 for(const [path,variant] of [["components/TeamDirectoryScreen.tsx","teams"],
 ["app/players.tsx","players"],["app/players/[id].tsx","profile"]]){
  assert.match(src(path),new RegExp(`loading \\? <ContentLoadingPlaceholder variant="${variant}"`));
 }
 const leagues=src("components/LeagueDirectoryScreen.tsx");
 assert.match(leagues,/data=\{visibleItems\}/);
 assert.match(leagues,/ListEmptyComponent=\{\(loading\|\|loadedScope!==currentScope&&!error\) \? <ContentLoadingPlaceholder variant="leagues"/);
 const games=src("app/fan-live.tsx");
 assert.match(games,/scheduleView === "checking" \? <ContentLoadingPlaceholder variant="fixtures"/);
 assert.match(games,/scheduleView === "unavailable"|scheduleView==="stale"/);
});

test("profile reveal animates only authoritative display; refreshes do not replay",()=>{
 const profile=src("components/NativePlayerSocialStats.tsx"),route=src("app/players/[id].tsx");
 assert.match(profile,/snapshot\?\.scope === scope \? profileCountRows\(snapshot.counts,own\) : \[\]/);
 assert.match(profile,/entering=\{revealInitial&&!reduced\?statEntry:undefined\}/);
 assert.match(profile,/row\.value\.toLocaleString\("en-US"\)/);
 assert.match(profile,/accessibilityLabel=\{row\.value\+" "\+row\.label\}/);
 assert.match(route,/revealInitial=\{refreshId===0&&revision===0\}/);
 assert.doesNotMatch(profile,/withTiming\(row\.value|Math\.random/);
});
