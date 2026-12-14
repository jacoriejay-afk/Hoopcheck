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
