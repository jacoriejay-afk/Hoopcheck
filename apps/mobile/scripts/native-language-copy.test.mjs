import assert from "node:assert/strict";
import { test } from "node:test";
import { nativeLanguageCopy,nativeText,nativeDirection } from "../src/native/languageCopy.ts";
test("all 19 onboarding locales cover every declared key",()=>{
 const keys=Object.keys(nativeLanguageCopy.en).sort();
 assert.equal(Object.keys(nativeLanguageCopy).length,19);
 for(const [locale,copy] of Object.entries(nativeLanguageCopy)){
  assert.deepEqual(Object.keys(copy).sort(),keys);
  for(const key of keys)assert.ok(copy[key]?.trim(),locale+":"+key);
 }
 assert.equal(nativeText("az","language"),"Üstünlük verilən dil");
 assert.equal(nativeText("es","create"),"Crear cuenta");
 assert.equal(nativeText("invalid","language"),nativeLanguageCopy.en.language);
 assert.equal(nativeDirection("ar"),"rtl");assert.equal(nativeDirection("he"),"rtl");assert.equal(nativeDirection("en"),"ltr");
});

import { featureCopy,nativeFeatureText } from "../src/native/featureCopy.ts";
import { nativeNavigationText } from "../src/native/navigationCopy.ts";
import { nativeLocales,formatNativeDate,formatNativeNumber } from "../src/native/languageFormat.ts";
test("feature labels cover every onboarding locale without missing keys",()=>{
 const locales=Object.keys(nativeLanguageCopy).sort();
 const keys=Object.keys(featureCopy.en).sort();
 assert.deepEqual(Object.keys(featureCopy).sort(),locales);
 for(const locale of locales){
  assert.deepEqual(Object.keys(featureCopy[locale]).sort(),keys);
  for(const key of keys)assert.ok(featureCopy[locale][key]?.trim(),locale+":"+key);
 }
 assert.equal(nativeFeatureText("az","All"),"Hamısı");
 assert.equal(nativeFeatureText("es","Create a post"),"Crear una publicación");
 assert.equal(nativeFeatureText("en","HoopGroups"),"HoopGroups");
 assert.equal(nativeFeatureText("en","constructor"),"constructor");
});
test("navigation and regional formatting preserve canonical data",()=>{
 assert.deepEqual(Object.keys(nativeLocales).sort(),Object.keys(nativeLanguageCopy).sort());
 const date=new Date("2026-12-13T12:00:00Z");
 const before=date.toISOString();
 for(const [language,locale] of Object.entries(nativeLocales)){
  assert.equal(formatNativeNumber(language,1234.5),new Intl.NumberFormat(locale).format(1234.5));
  assert.equal(formatNativeDate(language,date,{timeZone:"UTC"}),new Intl.DateTimeFormat(locale,{timeZone:"UTC"}).format(date));
  assert.ok(nativeNavigationText(language,"Settings").trim());
  assert.equal(nativeNavigationText(language,"HoopCam"),"HoopCam");
 }
 assert.equal(date.toISOString(),before);
 assert.equal(formatNativeDate("en","not-a-date"),"");
 assert.equal(formatNativeNumber("en",10,{style:"currency",currency:"USD"}),"$10.00");
});
