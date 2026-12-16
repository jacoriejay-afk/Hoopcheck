import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {compareOfferCash,describeOfferComparison,emptyOffer,formatOfferMoney,offerMinorUnits,offerText,summarizeOffer,unresolvedOfferQuestions,validFirstPaymentDate} from "../lib/pre-sign/offer-comparison.ts";

test("compares take-home inputs after entered costs only, including explicit zero",()=>{
 const a={...emptyOffer,cash:"4500.10",costs:"0",housing:"writtenIncluded"};
 const b={...emptyOffer,cash:"5000",costs:"1000"};
 assert.deepEqual(compareOfferCash(a,b,"en"),{status:"comparable",difference:50010,higher:"a",currency:"USD"});
 assert.deepEqual(summarizeOffer(a,"en").unresolved,["Return flights","Payment schedule"]);
 assert.equal(summarizeOffer({...a,months:"5"},"en").monthly,90002);
 assert.equal(summarizeOffer({...a,months:"0"},"en").monthly,null);
 assert.equal(summarizeOffer({...a,cash:"4500",months:"٥"},"ar").monthly,90000);
 assert.equal(summarizeOffer({...a,cash:"4500",months:"۵"},"ar").monthly,90000);
 assert.equal(summarizeOffer({...a,cash:"4500",months:"٦١"},"ar").monthly,null);
 assert.equal(compareOfferCash(a,{...b,costs:""},"en").status,"missing-amounts");
 assert.equal(compareOfferCash(a,{...b,currency:"EUR"},"en").status,"different-currencies");
 assert.match(formatOfferMoney(-2500,"USD","en"),/-USD\s*25\.00/);
});
test("uses currency minor units, supports localized decimal input and rejects ambiguous grouping",()=>{
 assert.equal(offerMinorUnits("۱۲٫۵۰۰","KWD","ar"),12500);
 assert.equal(offerMinorUnits("12,50","EUR","de"),1250);
 assert.equal(offerMinorUnits("1.234","EUR","de"),null);
 assert.equal(offerMinorUnits("100.5","JPY","en"),null);
 for(const input of ["1,000","$50","-1","1e3","  ","123456789"])assert.equal(offerMinorUnits(input,"USD","en"),null);
});
test("offer inputs are session-only and the existing pre-sign checklist remains separate",()=>{
 const web=readFileSync(new URL("../app/pre-sign/page.tsx",import.meta.url),"utf8");
 const native=readFileSync(new URL("../apps/mobile/app/pre-sign.tsx",import.meta.url),"utf8");
 const webTool=readFileSync(new URL("../components/PremiumOfferCompare.tsx",import.meta.url),"utf8");
 const nativeTool=readFileSync(new URL("../apps/mobile/components/PremiumOfferCompare.tsx",import.meta.url),"utf8");
 assert.match(web,/NEXT_PUBLIC_HOOPCHECK_PREMIUM_OFFER_COMPARE==="true"&&owner/);
 assert.match(web,/checks.map/);
 assert.match(native,/PREMIUM_OFFER_COMPARE==="true".*account\.user\.accountType==="player".*account\.tier==="premium"/);
 assert.match(native,/preSignChecks\.map/);
 assert.match(webTool,/confirm_active_account_session/);
 assert.match(webTool,/assuranceForVerifiedUser/);
 for(const src of [webTool,nativeTool])assert.doesNotMatch(src,/localStorage|sessionStorage|AsyncStorage|\.insert\(/);
});

test("one-offer review keeps bonuses outside guaranteed results and suggests only generic questions",()=>{
 const offer={...emptyOffer,cash:"3600",costs:"600",conditionalBonus:"9000",firstPaymentDate:"2027-02-30"};
 assert.equal(summarizeOffer(offer,"en").afterCosts,300000);
 assert.equal(validFirstPaymentDate(offer.firstPaymentDate),false);
 assert.equal(validFirstPaymentDate("2028-02-29"),true);
 const questions=unresolvedOfferQuestions(offer,"en");
 assert.ok(questions.some(q=>q.includes("first guaranteed payment")));
 assert.ok(questions.some(q=>q.includes("housing")));
 assert.doesNotMatch(questions.join(" "),/3600|600|9000|2027-02-30/);
});

test("localized offer copy preserves cash comparisons and generic questions",()=>{
 const a={...emptyOffer,cash:"100",costs:"0"},b={...emptyOffer,cash:"50",costs:"0"};
 for(const locale of ["en","es","fr","de","tr","pt","it","el","ar","ru","az","pl","zh","ja","sr","fi","he","lt","uk"]) {assert.ok(offerText(locale,"title"));assert.equal(summarizeOffer(a,locale).afterCosts,10000);assert.ok(unresolvedOfferQuestions(a,locale).length);assert.doesNotMatch(describeOfferComparison(a,b,locale),/\{offer\}|\{amount\}/);}
 assert.equal(offerText("es","currency"),"Moneda");assert.deepEqual(summarizeOffer(a,"es").unresolved,["Alojamiento","Vuelos de regreso","Calendario de pagos"]);
 assert.equal(offerText("unsupported","currency"),offerText("en","currency"));
});
