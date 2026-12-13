import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("public deletion landing page links to existing verified request flow",()=>{
 const page=read("app/delete-account/page.tsx");
 assert.match(page,/HoopCheck account and associated personal data/);
 assert.match(page,/href="\/privacy-center\?request=deletion"/);
 assert.match(page,/Cancellation is not a condition/);
 assert.match(page,/not a completed deletion/);
 assert.doesNotMatch(page,/use client|supabase|fetch\(/);
 assert.ok(read("app/privacy/page.tsx").includes('href="/delete-account"'));
});
test("public child safety standards prohibit CSAE and route to existing security support",()=>{
 const page=read("app/child-safety/page.tsx");
 assert.match(page,/prohibits child sexual abuse and exploitation \(CSAE\)/);
 assert.match(page,/href="\/support\?childSafety=1"/);
 assert.match(page,/Do not attach or reproduce/);
 assert.ok(read("app/community-guidelines/page.tsx").includes('href="/child-safety"'));
 const support=read("app/support/page.tsx");
 assert.match(support,/get\("childSafety"\) === "1"[\s\S]*?setCategory\("security"\)[\s\S]*?setPriority\("high"\)/);
});
test("public entry pages discoverable without weakening deletion holds",()=>{
 const sitemap=read("app/sitemap.ts");
 for(const route of ["/delete-account","/child-safety"]) assert.ok(sitemap.includes('entry("'+route+'"'));
 assert.match(read("app/api/account/delete/route.ts"),/status: 409/);
 assert.ok(read("app/api/account/deletion-request/route.ts").includes('ACCOUNT_DELETION_WORKFLOW_ENABLED !== "true"'));
 assert.ok(read("lib/server/account-deletion-orchestrator.ts").includes('ACCOUNT_DELETION_WORKER_ENABLED==="true"'));
});
