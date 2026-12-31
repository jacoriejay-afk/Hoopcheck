import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
// CI runs on Node 20. Use the checked-in TypeScript dependency to load the
// same locale dictionaries as the app without relying on native TS imports.
const load=p=>{
 const exports={};
 const compiled=ts.transpileModule(read(p),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}});
 new Function("exports",compiled.outputText)(exports);
 return exports;
};
const {privacySettingsText}=load("lib/mobile-copy/privacy-settings-copy.ts");
const {nativeLanguageCopy}=load("apps/mobile/src/native/languageCopy.ts");
test("web account and profile use request entry, not legacy destructive API",()=>{
 for(const p of ["app/account/page.tsx","app/profile/page.tsx"]){
  const s=read(p);assert.ok(s.includes('href="/privacy-center?request=deletion"'));
  assert.doesNotMatch(s,/\/api\/account\/delete|account_deleted=true/);
 }
});
test("web deletion entry preselects only explicit request and preserves login return",()=>{
 const s=read("app/privacy-center/page.tsx");
 assert.ok(s.includes('get("request") === "deletion"'));
 assert.ok(s.includes('if (deletionEntry) setType("deletion")'));
 assert.ok(s.includes('encodeURIComponent(deletionEntry ? "/privacy-center?request=deletion" : "/privacy-center")'));
 assert.ok(s.includes("Your account has not been deleted."));
 assert.ok(s.includes('getUser(token)'));
 assert.ok(s.includes('requester_id: userId'));
});
test("disabled native workflow exposes native privacy review without activation",()=>{
 const s=read("apps/mobile/app/account/delete.tsx"),p=read("apps/mobile/app/account/privacy-center.tsx");
 assert.ok(s.includes('EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED === "true"'));
 assert.ok(s.includes('pathname:"/account/privacy-center",params:{request:"deletion"}'));
 assert.ok(p.includes('request === "deletion" || request === "export" ? request : "access"'));
 assert.ok(p.includes('useState<PrivacyRequestType>(initialType)'));
 assert.match(p,/type==="deletion"\?<Text[^>]*>\{copy\("deletionReview"\)\}<\/Text>:null/);
 assert.match(p,/privacyRequestPayload\(owner,type,details\)/);
 assert.match(p,/supabase\.from\("privacy_requests"\)\.insert\(payload\)\.setHeader\("Authorization", "Bearer "\+token\)/);
 assert.match(p,/setFeedback\("submitted"\)/);
 assert.doesNotMatch(p,/\/api\/account\/(?:delete|deletion-request)|auth\.admin|deleteUser\(/);
});
test("every supported language says the deletion request is reviewed, not immediately executed",()=>{
 const expected={
  en:["request for review","does not delete your account immediately"],
  es:["para su revisión","No elimina tu cuenta de inmediato"],
  fr:["pour examen","n’est pas supprimé immédiatement"],
  de:["zur Prüfung","nicht sofort gelöscht"],
  tr:["incelemeye","hemen silinmez"],
  pt:["para análise","não é eliminada imediatamente"],
  it:["per un controllo","non viene eliminato subito"],
  el:["για έλεγχο","δεν διαγράφεται αμέσως"],
  ar:["للمراجعة","لا يُحذف حسابك فورًا"],
  ru:["на рассмотрение","не удаляется сразу"],
  az:["baxılmaq üçün","dərhal silinmir"],
  pl:["do rozpatrzenia","nie zostanie usunięte od razu"],
  zh:["提交审核","不会立即删除"],
  ja:["審査に送信","すぐに削除されるわけではありません"],
  sr:["на разматрање","неће одмах бити обрисан"],
  fi:["käsittelyyn","ei poisteta heti"],
  he:["לבדיקה","לא יימחק מיד"],
  lt:["peržiūrėti","iš karto neištrinama"],
  uk:["на розгляд","не видаляється одразу"],
 };
 assert.deepEqual(Object.keys(expected).sort(),Object.keys(nativeLanguageCopy).sort());
 for(const [locale,[review,noImmediateDeletion]] of Object.entries(expected)){
  const warning=privacySettingsText(locale,"deletionReview");
  assert.ok(warning.includes(review),locale+" must explain review");
  assert.ok(warning.includes(noImmediateDeletion),locale+" must rule out immediate deletion");
  if(locale!=="en")assert.notEqual(warning,privacySettingsText("en","deletionReview"));
 }
});
test("legacy delete remains stopped and request/worker/export remain opt-in",()=>{
 assert.match(read("app/api/account/delete/route.ts"),/status: 409/);
 assert.ok(read("app/api/account/deletion-request/route.ts").includes('ACCOUNT_DELETION_WORKFLOW_ENABLED !== "true"'));
 assert.ok(read("lib/server/account-deletion-orchestrator.ts").includes('ACCOUNT_DELETION_WORKER_ENABLED==="true"'));
 assert.ok(read("app/api/account/export-job/route.ts").includes('ACCOUNT_EXPORT_FULFILLMENT_ENABLED!=="true"'));
});
