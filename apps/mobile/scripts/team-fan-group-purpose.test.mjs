import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync} from "node:fs";
import {fanGroupStarters,fanGroupStarterDraft} from "../../../lib/social/fan-group-starters.ts";

test("fan discussion prompts are unique, prefill drafts only, and do not replace text",()=>{
 assert.equal(new Set(fanGroupStarters.map(item=>item.id)).size,3);
 for(const starter of fanGroupStarters){
  assert.equal(fanGroupStarterDraft("",starter.id),starter.draft);
  assert.equal(fanGroupStarterDraft("Supporter’s in-progress post",starter.id),"Supporter’s in-progress post");
 }
});
test("Fan Groups use exact existing Club Branding authorization and only members can use prompts",()=>{
 const web=readFileSync(new URL("../../../app/team-hub/groups/[teamId]/page.tsx",import.meta.url),"utf8");
 const native=readFileSync(new URL("../app/team-hub/groups/[teamId].tsx",import.meta.url),"utf8");
 const server=readFileSync(new URL("../../../app/api/club-branding/route.ts",import.meta.url),"utf8");
 assert.match(web,/<ClubBrandStudio[^>]+clubId=\{teamId\} edit/);
 assert.match(web,/canParticipate && <section[^\n]+fanGroupStarterDraft/);
 assert.match(native,/<ClubBrandStudio[^>]+clubId=\{teamId\} owner=\{uid\}/);
 assert.match(native,/participates \? <View[^\n]+fanGroupStarterDraft/);
 assert.match(server,/if\(!actor\|\|claim\?\.requester_id!==actor\)/);
 assert.match(web,/setDraft\(previous=>fanGroupStarterDraft\(previous,starter.id\)\)/);
 assert.match(native,/setDraft\(previous=>fanGroupStarterDraft\(previous,starter.id\)\)/);
});
