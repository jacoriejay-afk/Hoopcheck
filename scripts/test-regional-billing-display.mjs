import {test} from "node:test";
import assert from "node:assert/strict";
import {billingDisclosure,formatUsdReference,regionalBillingCopy} from "../lib/billing/regional-display.ts";
import {PLAN_PRICES} from "../lib/plan-comparison.ts";
test("19 locales distinguish USD reference and provider prices without converting currency",()=>{
 assert.equal(Object.keys(regionalBillingCopy).length,19);
 for(const locale of Object.keys(regionalBillingCopy)){
  assert.ok(billingDisclosure(locale,"reference").trim());assert.ok(billingDisclosure(locale,"store").trim());
  for(const prices of Object.values(PLAN_PRICES))for(const price of Object.values(prices))assert.match(formatUsdReference(locale,price),/USD/);
 }
 assert.match(formatUsdReference("en",PLAN_PRICES.pro.month),/USD\s*4\.99/);
 assert.match(formatUsdReference("en",PLAN_PRICES.premium.year),/USD\s*101\.90/);
 assert.equal(billingDisclosure("constructor","reference"),billingDisclosure("en","reference"));
 assert.throws(()=>formatUsdReference("en","€4.99"));
});
