import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { womensClaimHandoffUrl } from "../src/native/womensClaimHandoff.ts";
const id = "11111111-1111-4111-8111-111111111111";
const input = { enabled: true, active: true, offline: false, accountType: "manager", teamId: id };
test("women's claim handoff stays women-scoped even for colliding IDs", () => {
  assert.equal(womensClaimHandoffUrl(input), "https://hoopcheck.online/womens/" + id);
  assert.equal(womensClaimHandoffUrl({...input, accountType: "coach"}), "https://hoopcheck.online/womens/" + id);
});
test("held flag, inactive, offline and ineligible accounts never get a claim link", () => {
  for (const changes of [{enabled:false},{active:false},{offline:true},{accountType:null},{accountType:"player"},{accountType:"fan"}]) assert.equal(womensClaimHandoffUrl({...input,...changes}),null);
});
test("untrusted IDs cannot change origin, path or attach credentials", () => {
  for (const teamId of ["../teams/"+id,"https://example.com",id+"?token=x",id+"#x",""]) assert.equal(womensClaimHandoffUrl({...input,teamId}),null);
});
test("native profile uses gated browser-only handoff, not claim writes", () => {
  const component=readFileSync(new URL("../components/WomensClaimHandoff.tsx",import.meta.url),"utf8");
  const screen=readFileSync(new URL("../app/womens/[id].tsx",import.meta.url),"utf8");
  assert.match(component,/EXPO_PUBLIC_TEAM_HQ_WOMENS_CLAIM_HANDOFF_ACCEPTED === "true"/);
  assert.match(component,/useNativeAccount\(\)/);
  assert.match(component,/WebBrowser\.openBrowserAsync\(url\)/);
  assert.doesNotMatch(component,/supabase|access_token|\.rpc\(|\.insert\(/);
  assert.match(screen,/<WomensClaimHandoff key=\{current.id\} teamId=\{current.id\}/);
});
