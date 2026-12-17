import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {arenaEnrollmentRoute,arenaEnrollmentDraft} from "../../../lib/team-hq/arena-enrollment-request.ts";

const club="11111111-1111-4111-8111-111111111111", game="ABCDEF00-2222-4222-8222-222222222222";
test("remaining Arena setup can only create a prefilled independent review draft",()=>{
 assert.deepEqual(arenaEnrollmentRoute(club,game,"venue_required"),{arenaTeam:club,arenaGame:game.toLowerCase(),arenaSetup:"venue_required"});
 assert.equal(arenaEnrollmentRoute(club,game,"mapping_and_issuer_present"),null);
 assert.equal(arenaEnrollmentRoute([club],game,"issuer_required"),null);
 assert.equal(arenaEnrollmentRoute(club,"attacker\ntext","issuer_required"),null);
 for(const s of ["venue_required","issuer_required"]){
  const draft=arenaEnrollmentDraft(club,game,s);
  assert.equal(draft.category,"team_request");assert.equal(draft.priority,"normal");
  assert.match(draft.description,/does not grant approval or attendance verification authority/);
  assert.match(draft.description,/Public official league or club evidence URL/);
 }
});
test("web and native open the existing ticket form only, with a deliberate submit",()=>{
 const load=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 for(const f of ["../app/account/arena-club-setup.tsx","../../../components/ManagerArenaSetupStatus.tsx"]){
  const screen=load(f);assert.match(screen,/arenaEnrollmentRoute\(/);
  assert.match(screen,/Request venue review/);assert.doesNotMatch(screen,/\.insert\(|\.update\(|\.rpc\(/);
 }
 for(const f of ["../app/account/support.tsx","../../../app/support/page.tsx"]){
  const form=load(f);assert.match(form,/arenaEnrollmentDraft\(/);assert.match(form,/Add the venue name and a public official source before submitting/);
  assert.match(form,/submitOwnedSupportTicket/);
 }
});
