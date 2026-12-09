import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {worldRegions,worldSearchCountry} from "../src/native/hoopWorld.ts";
test("HoopWorld provides unique curated destinations from the repository country baseline",()=>{
 const baseline=readFileSync(new URL("../../../reports/league-data-1/country-baseline-2026-11-28.csv",import.meta.url),"utf8");
 const countries=worldRegions.flatMap(region=>[...region.countries]);
 assert.equal(new Set(countries).size,countries.length);
 assert.equal(worldRegions.length,5);
 for(const region of worldRegions) for(const country of region.countries){
  assert.ok(baseline.includes('"'+country+'",'));
  assert.equal(worldSearchCountry(region.name,country),country);
 }
 assert.equal(worldSearchCountry("Europe","Japan"),null);
 assert.equal(worldSearchCountry("unknown","France"),null);
 assert.equal(worldSearchCountry("Europe","France,private.eq.true"),null);
});
test("HoopWorld delegates to the existing authorized search and never adds a data read",()=>{
 const ui=readFileSync(new URL("../components/HoopWorld.tsx",import.meta.url),"utf8");
 const explore=readFileSync(new URL("../components/ExploreLinks.tsx",import.meta.url),"utf8");
 assert.match(explore,/grouped && account \? <HoopWorld \/> : null/);
 assert.match(ui,/worldSearchCountry\(region.name,country\)/);
 assert.match(ui,/router.push\(\{pathname:"\/search",params:\{q\}\}\)/);
 assert.match(ui,/accessibilityState=\{\{selected:region.name===item.name\}\}/);
 assert.doesNotMatch(ui,/supabase|\.rpc\(|fetch\(|Location\.|AsyncStorage/);
});
