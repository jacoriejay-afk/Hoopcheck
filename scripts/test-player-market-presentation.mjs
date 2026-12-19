import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {test} from "node:test";
import ts from "typescript";
const source=await readFile(new URL("../lib/player-market/market-presentation.ts",import.meta.url),"utf8");
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {marketHeadline,marketInitials}=await import("data:text/javascript;base64,"+Buffer.from(compiled).toString("base64"));

test("market copy describes existing workflows rather than implying access",()=>{
  assert.equal(marketHeadline(true,false).lane,"PLAYER WORKSPACE");
  assert.match(marketHeadline(true,false).detail,/track applications/);
  assert.equal(marketHeadline(false,true).lane,"RECRUITING WORKSPACE");
  assert.match(marketHeadline(false,true).detail,/Scout available talent/);
  assert.equal(marketHeadline(false,false).lane,"BASKETBALL RECRUITMENT");
});

test("website and native keep account-controlled panels and market filters",async()=>{
  for (const path of ["components/PlayerMarketPanel.tsx","apps/mobile/components/PlayerMarketPanel.tsx"]){
    const text=await readFile(new URL("../"+path,import.meta.url),"utf8");
    assert.match(text,/marketHeadline\(canPlay,canRecruit\)/);
    assert.match(text,/setPosition\(/);
    assert.match(text,/setRegion\(/);
    assert.match(text,/shareConsent:true/);
    assert.match(text,/canRecruit&&/);
  }
});

test("market fallback identity is derived only from authorized names",()=>{
 assert.equal(marketInitials("Example Club"),"EC");
 assert.equal(marketInitials("  ","PL"),"PL");
 assert.equal(marketInitials(null,"CL"),"CL");
});
test("market cards keep consent, bounded pagination and data-derived country labels",async()=>{
 for(const path of ["components/PlayerMarketPanel.tsx","apps/mobile/components/PlayerMarketPanel.tsx"]){
  const s=await readFile(new URL("../"+path,import.meta.url),"utf8");
  assert.match(s,/marketInitials\(j\.team_name/);
  assert.match(s,/<MarketPlayerTradingCard key=\{p\.player_id\} player=\{p\} identity=\{identities\[p\.player_id\]\}/);
  const card=await readFile(new URL("../"+path.replace(/PlayerMarketPanel\.tsx$/,"MarketPlayerTradingCard.tsx"),import.meta.url),"utf8");
  assert.match(card,/const name=player\.display_name\?\.trim\(\)\|\|player\.username\?\.trim\(\)/);
  assert.match(card,/marketInitials\(name,"PL"\)/);
  assert.match(card,/identity\?\.avatar\?<ProfileAvatar/);
  assert.match(s,/countryFlag\(j\.country\)/);
  assert.match(s,/marketNextPageAllowed\(offset,/);
  assert.match(s,/shareConsent:true/);
 }
});

test("player identity uses the existing caller-scoped profile RPC and exact visible IDs",async()=>{
 const source=await readFile(new URL("../lib/player-market/use-market-player-identity.ts",import.meta.url),"utf8");
 assert.match(source,/rpc\("get_public_player_profile",\{p_user_id:id\}\)/);
 assert.match(source,/row\.id!==id/);
 assert.match(source,/current\.data\.session\.access_token!==token/);
 assert.match(source,/rows\.length>marketPageSize/);
 for(const path of ["components/useMarketPlayerIdentity.ts","apps/mobile/components/useMarketPlayerIdentity.ts"]){
  const hook=await readFile(new URL("../"+path,import.meta.url),"utf8");
  assert.match(hook,/snapshot\.rows===rows/);
  assert.match(hook,/subscribeMarketPlayerIdentity/);
 }
 assert.doesNotMatch(source,/from "react"/);
 assert.doesNotMatch(source,/\.from\(|current_country|service_role/);
});

test("club imagery resolves exact authorized job IDs, not club name guesses",async()=>{
 const source=await readFile(new URL("../lib/player-market/market-club-identity.ts",import.meta.url),"utf8");
 assert.match(source,/rpc\("player_market_job_team_ids",\{p_jobs:ids\}\)/);
 assert.match(source,/ids\.includes\(row\.job_id\)/);
 assert.match(source,/\.in\("id",teamIds\)/);
 assert.match(source,/current\.data\.session\.access_token!==token/);
 assert.doesNotMatch(source,/\.ilike\(|service_role/);
});

test("optional identity stays off until the signed rollout is accepted",async()=>{
 for(const [file,prefix] of [["components/PlayerMarketPanel.tsx","NEXT_PUBLIC"],["apps/mobile/components/PlayerMarketPanel.tsx","EXPO_PUBLIC"]]){
  const panel=await readFile(new URL("../"+file,import.meta.url),"utf8");
  assert.ok(panel.includes('process.env.'+prefix+'_HOOPCHECK_MARKET_PLAYER_IDENTITY_ACCEPTED==="true"&&tab==="players"'));
  assert.ok(panel.includes('process.env.'+prefix+'_HOOPCHECK_MARKET_CLUB_CRESTS_ACCEPTED==="true"&&tab==="jobs"'));
 }
 const crest=await readFile(new URL("../lib/player-market/market-club-identity.ts",import.meta.url),"utf8");
 assert.ok(crest.includes('startsWith("/storage/v1/object/public/team-logos/")'));
});
