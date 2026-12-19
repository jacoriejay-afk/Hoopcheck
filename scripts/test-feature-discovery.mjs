import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { test } from "node:test";
const source=(p)=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("feature discovery links resolve to existing web and native route files",()=>{
 const web=source("lib/directory/web-feature-catalog.ts"),native=source("apps/mobile/components/FeatureDiscovery.tsx");
 for(const match of web.matchAll(/(?:"href"|href):\s*"([^"]+)"/g)){
   const path=match[1].split("#")[0];
   assert.ok(existsSync(new URL("../app"+path+"/page.tsx",import.meta.url)),path);
 }
 for(const match of native.matchAll(/(?:href|pathname):\s*"([^"]+)"/g)){
   const path=match[1];
   assert.ok([".tsx","/index.tsx"].some(suffix=>existsSync(new URL("../apps/mobile/app"+path+suffix,import.meta.url))),path);
 }
});
test("workspace discovery is scoped to the current identity and verified grants",()=>{
 const web=source("app/directory/page.tsx"),native=source("apps/mobile/components/FeatureDiscovery.tsx");
 const workspace=source("components/useAccountWorkspaceAccess.ts");
 assert.match(web,/useAccountWorkspaceAccess\(userId,signedIn\)/);
 assert.match(workspace,/workspace\?\.id===userId/);
 assert.match(workspace,/!controller\.signal\.aborted&&result\?\.userId===userId/);
 const endpoint=source("app/api/account/workspaces/route.ts");
 assert.match(endpoint,/userId:\s*user\.id,\s*owner:/);
 assert.match(endpoint,/auth\.auth\.getUser\(token\)/);
 assert.match(workspace,/fetch\("\/api\/account\/workspaces"/);
 assert.match(workspace,/controller\.abort\(\)/);
 assert.doesNotMatch(workspace,/localStorage|analytics_events|trackEvent|directoryExperimentKey/);
 assert.doesNotMatch(web,/fetch\(/);
 assert.match(web,/if\(!grants\?\.\[access\]\)return false/);
 assert.match(native,/eligible:!!account\.workspaces\?\.owner/);
 assert.match(native,/eligible:!!account\.workspaces\?\.ambassador/);
 assert.match(native,/item\.eligible!==false&&item\.available/);
 assert.doesNotMatch(native,/Page unavailable/);
});

test("global search reuses role-filtered feature catalog and stable local ranking",()=>{
 const web=source("app/search/page.tsx"),native=source("apps/mobile/components/FeatureDiscovery.tsx");
 assert.match(web,/useAccountWorkspaceAccess\(userId,signedIn\)/);
 assert.match(web,/Boolean\(grants\?\.\[access\]\)/);
 assert.match(web,/canDiscover\(access,signedIn\?currentRole\?\.accountType[^;]*marketAvailable\)/);
 assert.match(native,/eligible:canBrowsePlayers\(role\)/);
 assert.match(native,/item\.eligible!==false/);
 assert.match(native,/rankSearch\(eligible,term/);
});
