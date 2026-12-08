import test from "node:test";
import assert from "node:assert/strict";
import { validTime, availableForDiscovery, isVerifiedOpportunity, matchAvailablePlayers, applicationTransition, canApply } from "../lib/player-market-policy.mjs";

const now=Date.parse("2026-11-30T12:00:00Z");
const future="2026-12-01T00:00:00Z", past="2026-11-29T00:00:00Z";
const viewer={active:true,authenticated:true,role:"coach"};
const player={active:true,role:"player",adult:true,visibility:"public",optedIn:true,blocked:false,blockCheckPassed:true,consentExpiresAt:future,position:"PG",yearsPro:4,preferredRegions:["Europe"],professionallyVerified:true};
const job={status:"active",recruiterAuthorized:true,recruiterActive:true,vacancyVerified:true,moderationApproved:true,upfrontFeeRequired:false,deadline:future};
const ctx={authenticated:true,ownsPlayerProfile:true,explicitShareConsent:true,blockCheckPassed:true,blocked:false,existingApplication:false};
test("strict timestamps",()=>{assert.equal(validTime(future),true);assert.equal(validTime("2026-02-30T00:00:00Z"),false);assert.equal(validTime("2026-12-01"),false);});
test("discovery requires all consent and eligibility checks",()=>{
  assert.equal(availableForDiscovery(player,viewer,now),true);
  for(const overrides of [{visibility:"private"},{visibility:"players_only"},{optedIn:false},{optedIn:undefined},{consentExpiresAt:past},{consentExpiresAt:new Date(now).toISOString()},{blocked:true},{blocked:undefined},{blockCheckPassed:undefined},{adult:false},{active:false},{role:"fan"}])assert.equal(availableForDiscovery({...player,...overrides},viewer,now),false);
  assert.equal(availableForDiscovery(player,{...viewer,role:"manager"},now),true);
  for(const overrides of [{role:"fan"},{role:"team_manager"},{active:false},{authenticated:false}])assert.equal(availableForDiscovery(player,{...viewer,...overrides},now),false);
});
test("jobs must be active, verified, moderated, unexpired and free of upfront fees",()=>{
  assert.equal(isVerifiedOpportunity(job,now),true);
  for(const overrides of [{status:"filled"},{recruiterAuthorized:false},{recruiterActive:false},{vacancyVerified:false},{moderationApproved:false},{upfrontFeeRequired:true},{upfrontFeeRequired:undefined},{deadline:past},{deadline:new Date(now).toISOString()}])assert.equal(isVerifiedOpportunity({...job,...overrides},now),false);
});
test("exact matching operates on already-authorized rows",()=>{
  const c={position:"pg",minimumYears:3,region:"europe",verifiedOnly:true};
  assert.deepEqual(matchAvailablePlayers([player,{...player,blocked:true},{...player,position:"SG"},{...player,yearsPro:2},{...player,preferredRegions:["Asia"]},{...player,professionallyVerified:false}],viewer,c,now),[player]);
  for(const overrides of [{minimumYears:-1},{minimumYears:51},{minimumYears:1.5},{position:null},{region:null},{verifiedOnly:undefined}])assert.deepEqual(matchAvailablePlayers([player],viewer,{...c,...overrides},now),[]);
});
test("application state machine denies reopening and unauthorized transitions",()=>{
  assert.equal(applicationTransition("submitted","viewed","recruiter"),true);
  assert.equal(applicationTransition("viewed","shortlisted","recruiter"),true);
  assert.equal(applicationTransition("shortlisted","closed","recruiter"),true);
  assert.equal(applicationTransition("shortlisted","withdrawn","applicant"),true);
  for(const [from,to,actor] of [["withdrawn","shortlisted","recruiter"],["closed","withdrawn","applicant"],["submitted","withdrawn","recruiter"],["submitted","shortlisted","applicant"],["submitted","viewed","fan"]])assert.equal(applicationTransition(from,to,actor),false);
});
test("applications require consent, ownership, active job and duplicate/block checks",()=>{
  assert.equal(canApply(job,player,ctx,now),true);
  for(const overrides of [{existingApplication:true},{existingApplication:undefined},{explicitShareConsent:false},{ownsPlayerProfile:false},{authenticated:false},{blocked:true},{blocked:undefined},{blockCheckPassed:false}])assert.equal(canApply(job,player,{...ctx,...overrides},now),false);
  assert.equal(canApply({...job,deadline:past},player,ctx,now),false);
  assert.equal(canApply(job,{...player,active:false},ctx,now),false);
});

test("release readiness stays closed while native Market transport is disabled", async()=>{
  const {readFile}=await import("node:fs/promises");
  const release=await readFile(new URL("../lib/player-market/player-market-release.ts",import.meta.url),"utf8");
  const transport=await readFile(new URL("../apps/mobile/src/native/playerMarketTransport.ts",import.meta.url),"utf8");
  assert.match(release,/PLAYER_MARKET_NAVIGATION_ACCEPTED:boolean\s*=\s*false/);
  assert.match(transport,/MARKET_CLIENT_ACCEPTED:boolean\s*=\s*false/);
});

test("web and native Market screens and directory links all honor the shared release gate",async()=>{
  const {readFile}=await import("node:fs/promises");
  const surfaces=[
    ["../app/player-market/page.tsx",/if\s*\(!PLAYER_MARKET_NAVIGATION_ACCEPTED\)/],
    ["../apps/mobile/app/player-market.tsx",/if\s*\(!PLAYER_MARKET_NAVIGATION_ACCEPTED\)/],
    ["../app/players/page.tsx",/PLAYER_MARKET_NAVIGATION_ACCEPTED\s*&&\s*<Link/],
    ["../apps/mobile/app/players.tsx",/PLAYER_MARKET_NAVIGATION_ACCEPTED\s*&&/],
  ];
  for(const [path,gate] of surfaces){
    const source=await readFile(new URL(path,import.meta.url),"utf8");
    assert.match(source,gate,`${path} must respect the shared Market release gate`);
  }
});

test("backend Player Market API remains hard-held regardless of environment flags",async()=>{
  const {readFile}=await import("node:fs/promises");
  const route=await readFile(new URL("../app/api/player-market/route.ts",import.meta.url),"utf8");
  assert.match(route,/MARKET_DATABASE_ACCEPTED:boolean\\s*=\\s*false/);
  assert.match(route,/const enabled=MARKET_DATABASE_ACCEPTED&&process\\.env\\.PLAYER_MARKET_ENABLED===\"true\"/);
});
