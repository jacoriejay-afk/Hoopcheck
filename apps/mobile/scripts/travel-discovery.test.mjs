import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
function load(path,require){const exports={};vm.runInNewContext(ts.transpileModule(read(path),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{exports,require});return exports;}
const flags=load("../src/countryFlag.ts",()=>{throw Error("unexpected import")});
const {matchingTravelLabels,travelDirectorySelection}=load("../src/native/travelDiscovery.ts",id=>{assert.equal(id,"../countryFlag");return flags;});
test("travel discovery uses exact catalog labels and never guesses countries",()=>{
 const values=matchingTravelLabels("AZ",["Azerbaijan","Austria","AZ","Azerbaijan","Portugal"]);
 assert.deepEqual(Array.from(values).sort(),["AZ","Azerbaijan"]);
 assert.equal(matchingTravelLabels("az",["Azerbaijan"]).length,0);
 assert.equal(matchingTravelLabels("PT",["Austria"]).length,0);
 assert.equal(travelDirectorySelection("womens-leagues").women,true);
 assert.equal(travelDirectorySelection("mens-teams").league,false);
});
test("manual discovery remains gated and only reads public directories",()=>{
 const screen=read("../app/account/travel-mode.tsx"),discovery=read("../components/TravelDiscovery.tsx"),layout=read("../app/_layout.tsx");
 assert.match(screen,/saved\?\.enabled&&saved\.countryCode/);
 assert.match(discovery,/if\(!NATIVE2_ENABLED\.travelMode\)return null/);
 assert.match(discovery,/row\.country===selected/);
 assert.doesNotMatch(discovery,/expo-location|\.insert\(|\.upsert\(|\.update\(|\.rpc\(/);
 assert.match(layout,/const inAppArea = \[[^\n]*"pre-sign"\]/);
});

test("travel discovery settles both country scans and directory pages after a stalled read",()=>{
 const discovery=read("../components/TravelDiscovery.tsx");
 assert.match(discovery,/readWithDeadline\(async\(\)=>league\?await readLeagueCountries[^\n]+15000\)/);
 assert.match(discovery,/readWithDeadline\(async\(\)=>await query\.abortSignal\(current\.controller\.signal\),15000\)/);
 assert.match(discovery,/function finish[^\n]+current\.controller\.abort\(\)/);
 assert.match(discovery,/if\(request\.current!==current\)return;/);
 assert.match(discovery,/finally\{finish\(current\);\}/);
});
