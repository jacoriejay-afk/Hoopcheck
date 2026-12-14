import assert from "node:assert/strict";
import test from "node:test";
import { accountDeletionText } from "../../../lib/mobile-copy/account-deletion-copy.ts";
import { nativeLanguageCopy } from "../src/native/languageCopy.ts";
import { decodeDeletionReceipt } from "../src/native/deletionReceipt.ts";
const receipt={requestId:"11111111-1111-4111-8111-111111111111",status:"pending",requestedAt:"2026-12-14T12:00:00Z",scheduledFor:"2026-12-14T13:00:00Z"};
test("native deletion only acknowledges the exact active request envelope",()=>{
 for(const status of ["pending","processing","failed"])assert.deepEqual(decodeDeletionReceipt(202,{...receipt,status,detail:"do not show"}),{...receipt,status});
 for(const code of [200,201,204,403,503])assert.equal(decodeDeletionReceipt(code,receipt),null);
 for(const proof of [null,[],{}, {...receipt,requestId:"unknown"}, {...receipt,status:"completed"}, {...receipt,requestedAt:"invalid"}, {...receipt,scheduledFor:"2026-12-13T13:00:00Z"}])
   assert.equal(decodeDeletionReceipt(202,proof),null);
});


test("native deletion status and fallback states have distinct translated copy in all supported locales",()=>{
 for(const locale of Object.keys(nativeLanguageCopy)){
   for(const key of ["pending","failed","noRequest","scheduled","cancelled","recorded","held","review","reauth","retention"]){
     assert.ok(accountDeletionText(locale,key)?.trim(),locale+":"+key);
     if(locale!=="en")assert.notEqual(accountDeletionText(locale,key),accountDeletionText("en",key),locale+":"+key);
   }
   assert.notEqual(accountDeletionText(locale,"recorded"),accountDeletionText(locale,"cancelled"));
 }
});
