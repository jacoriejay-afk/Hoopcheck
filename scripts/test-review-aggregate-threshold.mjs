import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
async function load(path) {
 const {outputText}=ts.transpileModule(read(path), {compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}});
 return import("data:text/javascript;base64," + Buffer.from(outputText).toString("base64"));
}
const {calculateReviewSummary}=await load("lib/review-summary.ts");
const {summarizeRatedCategory}=await load("lib/team-profile-rating-threshold.ts");
test("overall and category API summary stay blank with only four valid values",()=>{
 const rows=[1,2,3,4,null,0,6].map(overall_rating=>({overall_rating,payment_rating:overall_rating}));
 assert.equal(calculateReviewSummary(rows).overall_rating,null);
 assert.equal(calculateReviewSummary(rows,false).overall_rating,null);
 assert.equal(calculateReviewSummary(rows).payment_rating,null);
 rows.push({overall_rating:5,payment_rating:5});
 assert.equal(calculateReviewSummary(rows).overall_rating,3);
});
test("five valid ratings per category, not overall approved review count", () => {
 const rows=[1,2,3,4,null,0,6].map(payment_rating=>({payment_rating,communication_rating:5,overall_rating:4}));
 assert.equal(calculateReviewSummary(rows).payment_rating,null);
 assert.equal(calculateReviewSummary(rows).communication_rating,5);
 assert.equal(calculateReviewSummary(rows,false).payment_rating,undefined);
 assert.equal(calculateReviewSummary(rows).overall_rating,4);
 rows.push({payment_rating:5,communication_rating:5,overall_rating:4});
 assert.equal(calculateReviewSummary(rows).payment_rating,3);
});
test("category percentages and /5 scores share the five-rating threshold", () => {
 assert.deepEqual(summarizeRatedCategory([1,2,3,4,null,NaN,0,6],n=>n),{count:4,average:null,percentage:null});
 assert.deepEqual(summarizeRatedCategory([1,2,3,4,5],n=>n),{count:5,average:3,percentage:60});
});
test("team display is scoped and does not trust legacy category summaries", () => {
 const web=read("app/teams/[id]/page.tsx");
 assert.match(web,/canReadFullReviews \? reviews\.filter\(review => review\.team_id === id\)/);
 assert.equal([...web.matchAll(/summarizeRatedCategory\(teamRatingRows,/g)].length,2);
 assert.doesNotMatch(web,/value:publicSummary\.(payment|communication|professionalism|development)_rating/);
 const route=read("app/api/review-access/route.ts");
 assert.match(route,/Cache-Control": "private, no-store"/);
 assert.match(route,/\.eq\("status", "approved"\)/);
});
