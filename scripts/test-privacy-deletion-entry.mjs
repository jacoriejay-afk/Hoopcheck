import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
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
 assert.ok(p.includes('request === "deletion" ? "deletion" : "access"'));
 assert.ok(p.includes('useState<PrivacyRequestType>(initialType)'));
 assert.ok(p.includes('does not immediately delete your account'));
});
test("legacy delete remains stopped and request/worker/export remain opt-in",()=>{
 assert.match(read("app/api/account/delete/route.ts"),/status: 409/);
 assert.ok(read("app/api/account/deletion-request/route.ts").includes('ACCOUNT_DELETION_WORKFLOW_ENABLED !== "true"'));
 assert.ok(read("lib/server/account-deletion-orchestrator.ts").includes('ACCOUNT_DELETION_WORKER_ENABLED==="true"'));
 assert.ok(read("app/api/account/export-job/route.ts").includes('ACCOUNT_EXPORT_FULFILLMENT_ENABLED!=="true"'));
});
