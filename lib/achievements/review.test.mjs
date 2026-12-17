import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {parseAchievementReviewRows,reviewAchievementDecision} from "./review.ts";
const owner="11111111-1111-4111-8111-111111111111",player="22222222-2222-4222-8222-222222222222";
const fixture={id:"33333333-3333-4333-8333-333333333333",player_id:player,kind:"award",title:"Finals MVP",awarding_body:"Fixture League",awarded_on:"2026-01-01",evidence_url:"https://league.example/award"};
test("private review rows are bounded, cursor checked, narrow, and cannot be your own",()=>{
 assert.deepEqual(parseAchievementReviewRows([{...fixture,unknown_field:"discarded"}],owner,null),[fixture]);
 for(const [value,after] of [[[fixture],fixture.id],[[fixture,fixture],null],[[{...fixture,player_id:owner}],null],[[{...fixture,kind:"unknown"}],null],[null,null]]){
  assert.throws(()=>parseAchievementReviewRows(value,owner,after));
 }
});
test("approval requires a source confirmation and a nonempty decision note",()=>{
 assert.equal(reviewAchievementDecision(fixture,true," note ",false),null);
 assert.equal(reviewAchievementDecision(fixture,true," ",true),null);
 assert.equal(reviewAchievementDecision(fixture,false," ",false),null);
 assert.deepEqual(reviewAchievementDecision(fixture,true," League verified ",true),{p_claim:fixture.id,p_approve:true,p_review_note:"League verified"});
 assert.equal(reviewAchievementDecision(fixture,false," Not the claimant ",false).p_approve,false);
});
test("existing staff admin embeds only the gated, session-bound reviewer with an explicit evidence click",()=>{
 const ui=readFileSync(new URL("../../components/PlayerAchievementReview.tsx",import.meta.url),"utf8");
 const entry=readFileSync(new URL("../../app/admin/verification/page.tsx",import.meta.url),"utf8");
 assert.match(entry,/NEXT_PUBLIC_HOOPCHECK_PLAYER_ACHIEVEMENT_REVIEW_ENABLED === "true" && <PlayerAchievementReview/);
 assert.match(ui,/VerifiedAccountBoundary/);assert.match(ui,/assertCurrentScope\(scope\)/);
 assert.match(ui,/scope\.owner!==loadedOwner\.current/);assert.match(ui,/rel="noopener noreferrer"/);
 assert.match(ui,/result\.data===true/);assert.doesNotMatch(ui,/fetch\(|service.role/);
});
