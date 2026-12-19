import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { careerCountryStamps } from "../src/native/careerSummary.ts";
test("career passport stamps deduplicate supplied countries without inferring locations", () => {
  assert.deepEqual(careerCountryStamps([{country:" Austria "},{country:"austria"},{country:"Portugal"},{country:null},{country:""},{country:"Azerbaijan"},{country:"a".repeat(101)}]),["Austria","Portugal","Azerbaijan"]);
  assert.deepEqual(careerCountryStamps([]),[]);
});
test("career stamp display remains inside existing career gate and PDF stays separate", () => {
  const c=readFileSync(new URL("../components/PlayerCareer.tsx",import.meta.url),"utf8");
  assert.match(c,/if \(!courtsideFeatures\.careerStatistics\) return/);
  assert.match(c,/careerCountryStamps\(state\.rows\)/);
  assert.match(c,/!state\.loading && !state\.error && stamps\.length > 0/);
  const h=readFileSync(new URL("../components/RoleHub.tsx",import.meta.url),"utf8");
  assert.equal((h.match(/href: "\/account\/verification"/g)||[]).length,2);
});

test("profile Career shows read-only stamps and owner Passport without enabling private claims", () => {
  const page=readFileSync(new URL("../app/players/[id].tsx",import.meta.url),"utf8");
  assert.match(page,/profileTab==="Career" && activeScreen && !offline \? <PlayerCareer[^\n]+:career[^\n]+viewer=\{viewer\}/);
  assert.match(page,/profileTab==="Career" && player.id===viewerId && accountType==="player" && account\?\.user.id===viewerId && account.user.accountType==="player"\?<GlassCard[\s\S]*?<PlayerPassport player=\{player\}/);
  assert.equal((page.match(/<PlayerCareer[^>]+passportOnly/g)||[]).length,1);
  assert.match(page,/passportPreview=\{section==="passport"&&id===viewer.id\}/);
  const config=JSON.parse(readFileSync(new URL("../eas.json",import.meta.url),"utf8")).build.production.env;
  assert.equal(config.EXPO_PUBLIC_HOOPCHECK_CAREER_PASSPORT_ENABLED,"true");
  assert.equal(config.EXPO_PUBLIC_HOOPCHECK_CAREER_CLAIMS_ENABLED,"false");
  assert.equal(config.EXPO_PUBLIC_ROSTER_RESEARCH_CANDIDATE,undefined);
});
