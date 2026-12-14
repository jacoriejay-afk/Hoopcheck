import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {directoryDiscoveryLanguages as locales,directoryDiscoveryKeys as keys,directoryDiscoveryText as text,directoryCountryLabel,directoryRegionLabel,directoryLabelMatches} from "../lib/mobile-copy/directory-discovery-copy.ts";
import {worldRegions,worldSearchCountry} from "../apps/mobile/src/native/hoopWorld.ts";
assert.equal(locales.length,19);
assert.deepEqual(new Set(locales),new Set(["en","es","fr","de","tr","pt","it","el","ar","ru","az","pl","zh","ja","sr","fi","he","lt","uk"]));
for(const locale of locales){
 for(const key of keys)assert.ok(text(locale,key).trim(),`${locale}:${key}`);
 const n=new Intl.NumberFormat(locale).format(1234);
 assert.ok(text(locale,"count",n).includes(n));
 assert.ok(text(locale,"countryAction","$& {country}").includes("$& {country}"),"Do not parse substitutions within country data");
 for(const region of worldRegions)for(const country of region.countries){
   assert.equal(worldSearchCountry(region.name,country),country);
   assert.notEqual(directoryRegionLabel(locale,region.name),"");
 }
}
assert.equal(directoryCountryLabel("en","Türkiye","🇹🇷"),"Türkiye");
assert.equal(directoryCountryLabel("fr","Germany","🇩🇪"),"Allemagne");
assert.equal(directoryCountryLabel("ar","Germany","🇩🇪"),new Intl.DisplayNames("ar",{type:"region"}).of("DE"));
assert.equal(directoryCountryLabel("ar","A literal club alias",null),"A literal club alias");
assert.equal(directoryCountryLabel("ar","A literal club alias","🏀"),"A literal club alias");
assert.equal(directoryLabelMatches("es","México","Mexico","mexi"),true);
assert.equal(directoryLabelMatches("fr","Allemagne","Germany","allem"),true);
assert.equal(directoryLabelMatches("fr","Allemagne","Germany","germ"),true);
assert.equal(directoryLabelMatches("fr","Allemagne","Germany","italie"),false);
const native=readFileSync(new URL("../apps/mobile/components/TeamDirectoryFilters.tsx",import.meta.url),"utf8");
const globe=readFileSync(new URL("../apps/mobile/components/HoopWorld.tsx",import.meta.url),"utf8");
const search=readFileSync(new URL("../apps/mobile/app/search.tsx",import.meta.url),"utf8");
assert.match(native,/setChosen\(\{country:row.country,league:""\}\)/);
assert.match(native,/style=\{\{direction,gap:8\}\}/);
assert.match(globe,/worldSearchCountry\(region.name,country\)/);
assert.match(globe,/router.push\(\{pathname:"\/search",params:\{q\}\}\)/);
assert.match(search,/setCountry\(value\)/);
assert.match(search,/textAlign:direction==="rtl"\?"right":"left"/);
console.log("PASS directory localization: 19 languages, every translated key, regional counts, RTL inputs, local country matching, unchanged filter values and navigation IDs");
