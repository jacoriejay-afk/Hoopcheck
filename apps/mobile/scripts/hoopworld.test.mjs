import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {worldRegions,worldSearchCountry,worldRouteCountry,worldPins,projectWorldPoint,regionCenters,wrapLongitude} from "../src/native/hoopWorld.ts";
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
 assert.match(ui,/router.push\(\{pathname:"\/search",params:\{q,worldCountry:q\}\}\)/);
 assert.match(ui,/accessibilityState=\{\{selected:region.name===item.name\}\}/);
 assert.doesNotMatch(ui,/supabase|\.rpc\(|fetch\(|Location\.|AsyncStorage/);
});

test("geographic globe projects the visible hemisphere and wraps rotation",()=>{
 assert.equal(wrapLongitude(180),-180);
 assert.equal(wrapLongitude(-225),135);
 assert.equal(projectWorldPoint(0,180,0,0).front,false);
 assert.deepEqual(projectWorldPoint(0,0,0,0),{x:0,y:0,front:true});
 assert.equal(projectWorldPoint(91,0,0,0),null);
 assert.equal(projectWorldPoint(0,0,NaN,0),null);
 const all=new Set();
 for(let longitude=-180;longitude<180;longitude+=45)for(const pin of worldPins(0,longitude)){
  assert.ok(pin.x*pin.x+pin.y*pin.y<=1+1e-9);
  assert.equal(worldSearchCountry(pin.region,pin.country),pin.country);
  all.add(pin.country);
 }
 assert.equal(all.size,42);
 for(const region of worldRegions)assert.ok(worldPins(...regionCenters[region.name]).some(pin=>pin.region===region.name));
});
test("interactive globe keeps accessible country list and validates selected visible markers",()=>{
 const ui=readFileSync(new URL("../components/HoopWorld.tsx",import.meta.url),"utf8");
 assert.match(ui,/worldPins\(center\[0\],center\[1\]\)/);
 assert.match(ui,/accessibilityLabel=\{copy\(delta<0\?"rotateWest":"rotateEast"\)\}/);
 assert.match(ui,/copy\("countryAction",countryLabel\(country\)\)/);
 assert.match(ui,/pins.some\(pin=>pin.country===highlight.country && pin.region===highlight.region\)/);
 assert.match(ui,/worldSearchCountry\(highlight.region,highlight.country\)/);
 assert.match(ui,/region.countries.map/);
});

test("HoopWorld binds valid country selections to the exact Search country facet",()=>{
 for(const region of worldRegions) for(const country of region.countries) assert.equal(worldRouteCountry(country,country),country);
 for(const [query,country] of [["Georgia",undefined],["Berlin","Germany"],["France,private.eq.true","France,private.eq.true"],[["France"],"France"],["United States","United States of America"]]) assert.equal(worldRouteCountry(query,country),"");
 const search=readFileSync(new URL("../app/search.tsx",import.meta.url),"utf8");
 assert.match(search,/worldRouteCountry\(q, worldCountry\)/);
 assert.match(search,/useState\(routeCountry\)/);
 assert.match(search,/setTerm\(q\); setCountry\(routeCountry\)/);
 assert.match(search,/searchDirectory\(supabase, term, includePlayers, offsets, controller.signal, \{ country, verifiedOnly \}/);
});

test("HoopWorld may prefill a known travel country but only the Travel Mode save writes it",async()=>{
  const {worldTravelCountry,worldRegions}=await import("../src/native/hoopWorld.ts");
  assert.equal(worldTravelCountry("Azerbaijan"),"AZ");
  assert.equal(worldTravelCountry("Türkiye"),"TR");
  assert.equal(worldTravelCountry(["Portugal"]),null);
  assert.equal(worldTravelCountry("https://example.test"),null);
  for(const region of worldRegions)for(const country of region.countries)assert.match(worldTravelCountry(country),/^[A-Z]{2}$/);
  const map=readFileSync(new URL("../components/HoopWorld.tsx",import.meta.url),"utf8");
  const travel=readFileSync(new URL("../app/account/travel-mode.tsx",import.meta.url),"utf8");
  assert.match(map,/params:\{worldCountry:highlight.country\}/);
  assert.doesNotMatch(map,/saveManualTravel|\.upsert\(|\.rpc\(/);
  assert.match(travel,/pendingHint\.current=null/);
  assert.match(travel,/onPress=\{\(\)=>void save\(\)\}/);
});

test("HoopWorld renders the globe by default for both account and Explore entry",()=>{
 const map=readFileSync(new URL("../components/HoopWorld.tsx",import.meta.url),"utf8");
 const account=readFileSync(new URL("../app/account/hoopworld.tsx",import.meta.url),"utf8");
 assert.match(account,/<HoopWorld defaultOpen\/>/);
 assert.match(map,/defaultOpen=true/);
 assert.match(map,/useState\(defaultOpen\)/);
 assert.ok(map.indexOf("expanded:mapOpen")<map.indexOf('testID="hoopworld-globe"'));
 assert.match(map,/width:"100%",maxWidth:320,aspectRatio:1/);
 assert.match(map,/<Svg width="100%" height="100%" viewBox="0 0 240 240">/);
});
