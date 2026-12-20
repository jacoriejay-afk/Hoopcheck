import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import {directoryClubFacts,directoryLeagueFacts,directoryLeagueHref,directoryWebsite} from "../../../lib/directory/profile-facts.ts";

const id="00000000-0000-4000-8000-000000000001";
const source=(path)=>readFileSync(new URL(path,import.meta.url),"utf8");
test("club and league show identical fact fields even when records omit them",()=>{
 const names=(facts)=>facts.map(fact=>fact.label);
 assert.deepEqual(names(directoryClubFacts({})),["League","Location","Website"]);
 assert.deepEqual(names(directoryClubFacts({league_name:"League",city:"City",country:"Country",website:"https://example.test"})),["League","Location","Website"]);
 assert.deepEqual(names(directoryLeagueFacts({})),["Competition level","Season","Country","Website"]);
 assert.deepEqual(names(directoryLeagueFacts({level:"Top",season:"2025-2026",country:"Country"})),["Competition level","Season","Country","Website"]);
 assert.ok(directoryLeagueFacts({}).every(fact=>fact.value===null));
 assert.equal(directoryClubFacts({country:"  Country "})[1].value,"Country");
});
test("division routing rejects malformed IDs and websites cannot run arbitrary schemes",()=>{
 assert.equal(directoryLeagueHref("men",id),"/leagues/"+id);
 assert.equal(directoryLeagueHref("women",id),"/womens/leagues/"+id);
 assert.equal(directoryLeagueHref("women","../other"),null);
 for(const value of ["javascript:alert(1)","http://example.test","https://u:p@example.test","//example.test","https://example.test\\@bad.test"])
  assert.equal(directoryWebsite(value),null);
 assert.equal(directoryWebsite("https://example.test/path"),"https://example.test/path");
});
test("both web and native share facts; women’s optional fields stay compatible before migration",()=>{
 for(const p of ["../app/teams/[id].tsx","../app/womens/[id].tsx","../../../app/teams/[id]/page.tsx","../../../app/womens/[id]/page.tsx"])
  assert.match(source(p),/directoryClubFacts\(/);
 for(const p of ["../app/leagues/[id].tsx","../app/womens/leagues/[id].tsx","../../../app/leagues/[id]/page.tsx","../../../app/womens/leagues/[id]/page.tsx"])
  assert.match(source(p),/directoryLeagueFacts\(/);
 assert.match(source("../../../app/womens/[id]/page.tsx"),/initialLeagueHref=directoryLeagueHref\("women",publicIdentity\?\.leagueId\)/);
 assert.match(source("../app/womens/leagues/[id].tsx"),/PARITY_COLUMNS_ENABLED==="true"\?"id,name,country,level,logo_url,season,website":"id,name,country,level,logo_url"/);
 assert.match(source("../../../app/womens/leagues/[id]/page.tsx"),/PARITY_COLUMNS_ENABLED==="true"[\s\S]*?\? supabase.from\("womens_leagues"\).select\("id,name,country,level,logo_url,season,website"\)[\s\S]*?: supabase.from\("womens_leagues"\).select\("id,name,country,level,logo_url"\)/);
 assert.match(source("../../../app/womens/[id]/page.tsx"),/PARITY_COLUMNS_ENABLED==="true"[\s\S]*?\? supabase.from\("womens_teams"\).select\("id,name,country,city,league_id,league_name,logo_url,logo_bg,website"\)[\s\S]*?: supabase.from\("womens_teams"\).select\("id,name,country,city,league_id,league_name,logo_url,logo_bg"\)/);
});
