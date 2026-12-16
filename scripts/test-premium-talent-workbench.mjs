import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {exactPublicProspect,talentDraftText,talentRoleForTier,talentText} from "../lib/network/premium-talent.ts";
const id="12345678-1234-1234-1234-123456789abc";
const source={id,username:"baller",display_name:"Player Name",position:"Guard",current_team:"Club",email:"private@example.invalid",phone:"private phone"};
test("active paid tier and exact role are both required",()=>{
 assert.equal(talentRoleForTier("agent",{plan:"premium",status:"active"}),"agent");
 assert.equal(talentRoleForTier("scout",{plan:"premium",status:"active"}),"scout");
 for(const role of ["player","fan","coach","admin","manager","club_admin"])assert.equal(talentRoleForTier(role,{plan:"premium",status:"active"}),null);
 assert.equal(talentRoleForTier("scout",{plan:"pro",status:"active"}),null);
 assert.equal(talentRoleForTier("scout",{plan:"premium",status:"canceled"}),null);
 assert.equal(talentRoleForTier("scout",{plan:"premium",status:"active",current_period_end:"2020-01-01T00:00:00Z"}),null);
});
test("selection is exact and projected to public display fields",()=>{
 const profile=exactPublicProspect([source],"Baller");
 assert.deepEqual(profile,{id,username:"baller",displayName:"Player Name",position:"Guard",team:"Club"});
 assert.equal(exactPublicProspect([source],"ball"),null);
 assert.equal(exactPublicProspect([source,source],"baller"),null);
 assert.doesNotMatch(talentDraftText("agent",[profile],{[id]:"never include this"}),/never include|private@example/);
 assert.match(talentDraftText("scout",[profile],{[id]:"Private note"}),/Private scouting note: Private note/);
});
test("both pilot flags default off and the workbench neither stores drafts nor grants access",()=>{
 const route=readFileSync(new URL("../app/api/network/premium-talent/route.ts",import.meta.url),"utf8");
 const screen=readFileSync(new URL("../app/agents-hq/page.tsx",import.meta.url),"utf8");
 const draft=readFileSync(new URL("../components/PremiumTalentWorkbench.tsx",import.meta.url),"utf8");
 assert.match(route,/HOOPCHECK_PREMIUM_TALENT_WORKBENCH!=="true"/);
 assert.match(route,/readTrustViewer\(client,token!/);
 assert.match(route,/membership_entitlements/);
 assert.match(route,/private, no-store/);
 assert.doesNotMatch(route,/SERVICE_ROLE/);
 assert.match(screen,/NEXT_PUBLIC_HOOPCHECK_PREMIUM_TALENT_WORKBENCH==="true"/);
 assert.match(draft,/onAuthStateChange/);
 assert.doesNotMatch(draft,/localStorage|sessionStorage|indexedDB/);
 const native=readFileSync(new URL("../apps/mobile/app/account/agents-hq.tsx",import.meta.url),"utf8");
 const nativeDraft=readFileSync(new URL("../apps/mobile/components/PremiumTalentWorkbench.tsx",import.meta.url),"utf8");
 assert.match(native,/EXPO_PUBLIC_HOOPCHECK_PREMIUM_TALENT_WORKBENCH==="true".*account\.tier==="premium"/);
 assert.match(nativeDraft,/signal\.aborted/);
 assert.match(nativeDraft,/if\(file\.exists\)file\.delete/);
});

test("talent copy and exports follow selected language without changing the public projection",()=>{
 const profile=exactPublicProspect([source],"baller");
 for(const locale of ["en","es","fr","de","tr","pt","it","el","ar","ru","az","pl","zh","ja","sr","fi","he","lt","uk"]) {assert.ok(talentText(locale,"agent"));assert.ok(talentText(locale,"scout"));assert.match(talentDraftText("scout",[profile],{[id]:"note"},locale),/Player Name/);}
 assert.equal(talentText("es","add"),"Añadir perfil público");
 assert.match(talentDraftText("scout",[profile],{[id]:"note"},"es"),/Nota privada de ojeador: note/);
 assert.equal(talentText("unsupported","add"),talentText("en","add"));
});
