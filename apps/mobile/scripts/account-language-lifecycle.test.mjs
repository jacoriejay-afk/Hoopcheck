import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {nativeLanguageCopy} from "../src/native/languageCopy.ts";
import {readStoredAccountLanguage,ownerDisplayLanguage} from "../src/native/accountLanguage.ts";
import {settingsAlertCopy,settingsAlertText} from "../../../lib/mobile-copy/settings-alert-copy.ts";

test("a confirmed unset preference uses the device language and leaves language selection available",()=>{
 assert.equal(readStoredAccountLanguage(null),null);
 assert.equal(readStoredAccountLanguage(undefined),null);
 for(const locale of Object.keys(nativeLanguageCopy))assert.equal(readStoredAccountLanguage(locale),locale);
 for(const invalid of ["xx","constructor",[],4])assert.throws(()=>readStoredAccountLanguage(invalid));
 const settings=readFileSync(new URL("../components/AccountLanguageSetting.tsx",import.meta.url),"utf8");
 assert.match(settings,/data\.id!==owner/);
 assert.match(settings,/value!==undefined\?<LanguagePicker value=\{value\?\?language\}/);
 assert.match(settings,/if\(controller\.signal\.aborted\|\|confirmed!==next\)throw Error/);
});

test("a proven value may remain visible during the same owner's security refresh only",()=>{
 const snapshot={owner:"account-a",language:"ar"};
 assert.equal(ownerDisplayLanguage("account-a",snapshot,"en"),"ar");
 assert.equal(ownerDisplayLanguage("account-b",snapshot,"en"),"en");
 assert.equal(ownerDisplayLanguage(null,snapshot,"en"),"en");
 assert.equal(ownerDisplayLanguage("account-a",null,"he"),"he");
 const provider=readFileSync(new URL("../src/native/NativeLanguageProvider.tsx",import.meta.url),"utf8");
 assert.match(provider,/getOwnProfile<[\s\S]+?supabase,allowedOwner/);
 assert.match(provider,/generation.current===revision&&currentOwner.current===allowedOwner/);
 assert.match(provider,/ownerDisplayLanguage\(owner,snapshot,guest\)/);
});

test("shared settings and alerts label table covers all 19 existing locales",()=>{
 assert.deepEqual(Object.keys(settingsAlertCopy).sort(),Object.keys(nativeLanguageCopy).sort());
 const keys=Object.keys(settingsAlertCopy.en);
 assert.equal(keys.length,16);
 for(const locale of Object.keys(nativeLanguageCopy)){
  assert.deepEqual(Object.keys(settingsAlertCopy[locale]),keys);
  for(const key of keys)assert.ok(settingsAlertText(locale,key).trim(),`${locale}:${key}`);
 }
 assert.match(settingsAlertText("ar","languageSaveError"),/\p{Script=Arabic}/u);
 assert.match(settingsAlertText("he","languageSaveError"),/\p{Script=Hebrew}/u);
});
