import test from "node:test";
import assert from "node:assert/strict";
import {launchAccountCopy,launchAccountText,launchPurchaseText} from "../lib/mobile-copy/launch-account-copy.ts";
import {regionalBillingCopy} from "../lib/billing/regional-display.ts";
test("all 19 languages share complete privacy labels and purchase templates",()=>{
 assert.deepEqual(Object.keys(launchAccountCopy).sort(),Object.keys(regionalBillingCopy).sort());
 for(const [language,row] of Object.entries(launchAccountCopy)){
  assert.deepEqual(Object.keys(row),Object.keys(launchAccountCopy.en));
  for(const text of Object.values(row))assert.ok(text.trim());
  for(const trial of [true,false]){
   const copy=launchPurchaseText(language,trial,"5,99 €","6 months");
   assert.ok(copy.includes("5,99 €"));assert.ok(copy.includes("6 months"));assert.doesNotMatch(copy,/\{(?:price|period)\}/);
  }
 }
 assert.equal(launchAccountText("constructor","access"),"Access my data");
 assert.equal(launchPurchaseText("en",false,"5,99 €","month"),"5,99 € every month. No free trial.");
});
