import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import ts from "typescript";
import vm from "node:vm";
const source=readFileSync(new URL("./reviewer-attachment.ts",import.meta.url),"utf8");
const mod={exports:{}};
vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:mod,exports:mod.exports,URL});
const parse=mod.exports.safeVerificationAttachment;
const base="https://fixture.supabase.co",path="/storage/v1/object/sign/native2-verification-videos/11111111-1111-4111-8111-111111111111/22222222-2222-4222-8222-222222222222.mp4";
const url=base+path+"?token=fixture&download=hoopcheck-verification.mp4";
test("private same-origin signed attachment only",()=>{
 const result=parse({url,expiresIn:60},base);assert.equal(result.url,url);assert.equal(result.name,"hoopcheck-verification.mp4");
 for(const bad of [url.replace(base,"https://foreign.invalid"),url.replace("/sign/","/public/"),url.replace("native2-verification-videos","native2-verification-staging"),url.replace("&download=hoopcheck-verification.mp4",""),url+"&download=other",url.replace("token=fixture","token="),url+"#fragment"]){assert.equal(parse({url:bad,expiresIn:60},base),null);}
 assert.equal(parse({url,expiresIn:7200},base),null);
});
test("reviewer UI uses explicit independent hold and same-token recheck",()=>{
 const page=readFileSync(new URL("../../app/admin/verification/page.tsx",import.meta.url),"utf8");
 const ui=readFileSync(new URL("../../components/VerificationVideoReview.tsx",import.meta.url),"utf8");
 assert.match(page,/NEXT_PUBLIC_NATIVE2_VERIFICATION_VIDEO_REVIEW_ENABLED === "true"/);
 assert.match(ui,/after\.data\.session\?\.access_token!==session\.access_token/);
 assert.match(ui,/safeVerificationAttachment/);assert.match(ui,/redirect:"error"/);assert.doesNotMatch(ui,/iframe|localStorage|createSignedUrl/);
});
