import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {directoryBrowseDelay,visibleScopedDirectoryRows,searchLoadingPresentation} from "../src/native/directoryRouteLoading.ts";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("directory browse does not delay empty term; typed search still debounces",()=>{
 assert.equal(directoryBrowseDelay("",250),0);
 assert.equal(directoryBrowseDelay("  ",250),0);
 assert.equal(directoryBrowseDelay("coach",250),250);
});
test("directory projection rejects old query, division and owner-revision scopes",()=>{
 const current=JSON.stringify([2,"mens","coach"]);
 const rows=[{id:"x"}];
 assert.deepEqual(visibleScopedDirectoryRows(current,current,rows),rows);
 assert.deepEqual(visibleScopedDirectoryRows(current,null,rows),[]);
 for(const old of [[1,"mens","coach"],[2,"womens","coach"],[2,"mens","different"]])assert.deepEqual(visibleScopedDirectoryRows(current,JSON.stringify(old),rows),[]);
});
test("search status belongs to current request and warm results never show initial skeleton",()=>{
 const active="new";
 assert.equal(searchLoadingPresentation({requestKey:active,settledKey:"old",failureKey:"old",loading:false,hasMatchingResult:false}),"initial");
 assert.equal(searchLoadingPresentation({requestKey:active,settledKey:"old",failureKey:"old",loading:true,hasMatchingResult:true}),"refresh");
 assert.equal(searchLoadingPresentation({requestKey:active,settledKey:active,failureKey:null,loading:true,hasMatchingResult:true}),"refresh");
 assert.equal(searchLoadingPresentation({requestKey:active,settledKey:active,failureKey:active,loading:false,hasMatchingResult:false}),"error");
 assert.equal(searchLoadingPresentation({requestKey:active,settledKey:active,failureKey:"old",loading:false,hasMatchingResult:true}),"settled");
 assert.equal(searchLoadingPresentation({requestKey:active,settledKey:active,failureKey:null,loading:false,hasMatchingResult:false}),"settled");
});
test("coach and league browse use focus, synchronous request locks, owner revision, and recents invalidation",()=>{
 for(const path of ["app/coaches.tsx","components/LeagueDirectoryScreen.tsx"]){
   const s=read(path);
   assert.match(s,/const focused=useActiveScreen\(\)/);
   assert.match(s,/if\(!focused\|\|loadingRequest.current!==null\)return/);
   assert.match(s,/if\(!focused\)return;[\s\S]*directoryBrowseDelay\(/);
   assert.match(s,/if\(!delay\)first\(\)/);
   assert.match(s,/requestId.current\+\+;loadingRequest.current=null/);
   assert.match(s,/directoryRevision/);
   assert.match(s,/data=\{visibleItems\}/);
   assert.match(s,/visibleScopedDirectoryRows\(currentScope,loadedScope,items\)/);
   assert.match(s,/onSelect=\{updateTerm\}/);
   assert.match(s,/useCachedRead\(\)/);
 }
});
test("Activity reads only on Activity tab while owner/token/push checks stay intact",()=>{
 const s=read("app/notifications.tsx");
 assert.match(s,/useFocusEffect\(useCallback\(\(\) => \{[\s\S]*?if\(section!=="activity"\)return;\s*focused.current = true; void load\(\)/);
 assert.match(s,/\[section,flushPushRefresh, load, setFilter, setQuery, setPushMessage\]/);
 assert.match(s,/owner.current = null;setTotalUnread\(null\)/);
 assert.match(s,/generation.current\+\+; queuedPushRefresh.current=null/);
 assert.match(s,/setLoading\(true\);setRefreshing\(false\);setHasMore\(false\);setFailed\(false\);setError\(""\)/);
 assert.match(s,/loading \? copy.checking : failed \? settingsAlertText\(language,"alertsUnavailable"\)/);
 assert.match(s,/verifiedAlertSession\(supabase,signal/);
 assert.match(s,/refreshGroupAlertsForInbox\(supabase,scope\)/);
 assert.match(s,/after.data.session.access_token!==scope.bearer/);
 // Existing bearer verification is usually expressed as a full header.
});
test("search retains caller/role scopes, public-only cache and exact failure receipt",()=>{
 const s=read("app/search.tsx");
 assert.match(s,/requestKey=JSON.stringify\(\[scope,resultKey,revision,directoryRevision,retryId,selectedKind\]\)/);
 assert.match(s,/setFailureKey\(requestKey\)/);
 assert.match(s,/if \(!controller.signal.aborted\) \{setLoading\(false\);setSettledKey\(requestKey\)/);
 assert.match(s,/const currentResult=result\?\.term === term && result.scope === scope && result.filtersKey === filtersKey && result.offsets === offsets/);
 assert.match(s,/presentation==="refresh"\?state\("loading"\):""/);
 assert.match(s,/presentation==="initial" \? <Skeleton/);
 assert.match(s,/presentation==="settled" && !people.loading && \(!people.active\|\|people.result\?\.status!=="unavailable"\) && peopleRows.length===0 && result\?\.offsets/);
 assert.match(s,/const disk=peopleEnabled\|\|term.trim\(\).startsWith\("@"\)\|\|selectedKind==="players"/);
 assert.match(s,/publicCachedSearchGroups\(/);
 assert.match(s,/group.kind!=="players"\|\|includePlayers&&!peopleOwnsAll/);
 assert.match(s,/peopleOwnsAll=peopleOwnsUnifiedResults\(people.active,people.loading,people.result\?\.status\)/);
 assert.match(s,/focused&&!offline&&selectedKind==="all"&&!country&&!verifiedOnly/);
 assert.match(s,/publicTeams=groups.filter\(group=>group.kind==="teams"\|\|group.kind==="women"\)/);
});
