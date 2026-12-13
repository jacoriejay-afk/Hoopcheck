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
