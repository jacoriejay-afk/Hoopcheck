import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {CONTRACT_REVIEW_PROMPTS,summarizeContractReview} from "../../../lib/pre-sign/contract-review-prompts.ts";
test("web and native contract guidance share the same temporary self-assessment prompts",()=>{
 const screen=readFileSync(new URL("../app/pre-sign.tsx",import.meta.url),"utf8");
 const native=readFileSync(new URL("../components/NativeContractRedFlagCheck.tsx",import.meta.url),"utf8");
 const web=readFileSync(new URL("../../../components/ContractRedFlagCheck.tsx",import.meta.url),"utf8");
 assert.match(screen,/<NativeContractRedFlagCheck\s*\/>/);
 assert.match(native,/\.\.\/\.\.\/\.\.\/lib\/pre-sign\/contract-review-prompts/);
 const metro=readFileSync(new URL("../metro.config.js",import.meta.url),"utf8");
 assert.match(metro,/\.\.\/\.\.\/lib\/pre-sign/);
 for(const source of [native,web]){
  assert.match(source,/CONTRACT_REVIEW_PROMPTS.map/);
  assert.match(source,/summarizeContractReview\(answers\)/);
  assert.doesNotMatch(source,/localStorage|AsyncStorage|fetch\(/);
 }
 assert.equal(CONTRACT_REVIEW_PROMPTS.length,8);
 assert.equal(summarizeContractReview({pay:"concern",term:"unsure"}).concerns.length,1);
 assert.equal(summarizeContractReview({pay:"concern",term:"unsure"}).unresolved.length,7);
 assert.match(native,/accessibilityRole="radio"/);
 assert.match(native,/accessibilityRole="radiogroup" accessibilityLabel=\{item.title\}/);
});

test("shared contract prompts resolve from the narrow Metro pre-sign watch directory",()=>{
 const metro=readFileSync(new URL("../metro.config.js",import.meta.url),"utf8");
 const native=readFileSync(new URL("../components/NativeContractRedFlagCheck.tsx",import.meta.url),"utf8");
 assert.ok(metro.includes('path.resolve(__dirname, "../../lib/pre-sign")'));
 assert.ok(native.includes("../../../lib/pre-sign/contract-review-prompts"));
 assert.doesNotMatch(native,/from ["\']\.\.\/\.\.\/\.\.\/lib\/contract-review-prompts["\']/);
});
