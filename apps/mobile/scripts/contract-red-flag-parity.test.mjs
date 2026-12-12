import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {CONTRACT_REVIEW_PROMPTS,summarizeContractReview} from "../../../lib/pre-sign/contract-review-prompts.ts";
test("web and native contract guidance share the same temporary self-assessment prompts",()=>{
 const screen=readFileSync(new URL("../app/pre-sign.tsx",import.meta.url),"utf8");
 const native=readFileSync(new URL("../components/NativeContractRedFlagCheck.tsx",import.meta.url),"utf8");
 const web=readFileSync(new URL("../../../components/ContractRedFlagCheck.tsx",import.meta.url),"utf8");
 assert.match(screen,/<NativeContractRedFlagCheck\s*\/>/);
 assert.match(native,/\.\.\/\.\.\/\.\.\/lib\/pre-sign\/contract-review-prompts/);
 const metro=readFileSync(new URL("../metro.config.js",import.meta.url),"utf8");
 assert.match(metro,/\.\.\/\.\.\/lib\/pre-sign/);
 for(const source of [native,web]){
  assert.match(source,/CONTRACT_REVIEW_PROMPTS.map/);
  assert.match(source,/summarizeContractReview\(answers\)/);
  assert.doesNotMatch(source,/localStorage|AsyncStorage|fetch\(/);
 }
 assert.equal(CONTRACT_REVIEW_PROMPTS.length,8);
 assert.equal(summarizeContractReview({pay:"concern",term:"unsure"}).concerns.length,1);
 assert.equal(summarizeContractReview({pay:"concern",term:"unsure"}).unresolved.length,7);
 assert.match(native,/accessibilityRole="radio"/);
 assert.match(native,/accessibilityRole="radiogroup" accessibilityLabel=\{item.title\}/);
});

test("shared contract prompts resolve from the narrow Metro pre-sign watch directory",()=>{
 const metro=readFileSync(new URL("../metro.config.js",import.meta.url),"utf8");
 const native=readFileSync(new URL("../components/NativeContractRedFlagCheck.tsx",import.meta.url),"utf8");
 assert.ok(metro.includes('path.resolve(__dirname, "../../lib/pre-sign")'));
 assert.ok(native.includes("../../../lib/pre-sign/contract-review-prompts"));
 assert.doesNotMatch(native,/from ["\']\.\.\/\.\.\/\.\.\/lib\/contract-review-prompts["\']/);
});

test("club-specific pre-sign research separates colliding directory identities and personal progress",async()=>{
 const {preSignTeam,preSignTeamFromQuery,preSignTeamPath,preSignTeamHref,preSignResearchHref,preSignChecklistKey,normalizePreSignProgress,preSignChecks}=await import("../../../lib/pre-sign/checks.ts");
 const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
 const men=preSignTeam("men",id),women=preSignTeam("women",id);
 assert.notEqual(preSignChecklistKey(men),preSignChecklistKey(women));
 assert.notEqual(preSignChecklistKey(men),preSignChecklistKey(null));
 assert.equal(preSignTeamPath(women),"/womens/"+id);
 assert.deepEqual(preSignTeamFromQuery(new URL(preSignTeamHref(women),"https://hoopcheck.online").searchParams),women);
 assert.equal(preSignTeamFromQuery(new URLSearchParams("directory=men&directory=women&teamId="+id)),null);
 assert.equal(preSignTeam(["men","women"],id),null);
 assert.equal(preSignTeam("men","../account"),null);
 const find=id=>preSignChecks.find(check=>check.id===id);
 assert.equal(preSignResearchHref(find("pay"),men),"/teams/"+id+"#pay-transparency");
 assert.equal(preSignResearchHref(find("pay"),women),"/womens/"+id+"#reviews");
 assert.equal(preSignResearchHref(find("roster"),women),"/womens/"+id+"#roster");
 assert.equal(preSignResearchHref(find("references"),women),"/players");
 assert.deepEqual(normalizePreSignProgress(["identity","identity","invalid","pay"]),["identity","pay"]);
});

test("selected Pre-Sign club survives trusted native links and sign-in handoff without carrying other parameters",async()=>{
 const {nativeDestination}=await import("../src/native/deepLinks.ts");
 const {rememberDestination,takeDestination}=await import("../src/native/pendingDestination.ts");
 const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
 for(const directory of ["men","women"]){
  const path="/pre-sign?directory="+directory+"&teamId="+id;
  assert.equal(nativeDestination("https://hoopcheck.online"+path+"&secret=discard"),path);
  assert.equal(nativeDestination("hoopcheck://"+path.slice(1)),path);
  rememberDestination(path+"&secret=discard");assert.equal(takeDestination(),path);
 }
 for(const path of ["/pre-sign?directory=men&directory=women&teamId="+id,"/pre-sign?directory=women&teamId=invalid","/pre-sign?directory=men&teamId="+id+"&teamId="+id]){
  assert.equal(nativeDestination(path),"/pre-sign");rememberDestination(path);assert.equal(takeDestination(),"/pre-sign");
 }
 assert.equal(nativeDestination("https://evil.example/pre-sign?directory=men&teamId="+id),"/");
 const web=readFileSync(new URL("../../../app/pre-sign/page.tsx",import.meta.url),"utf8");
 assert.match(web,/useSearchParams\(\)/);
 const {nativePreSignProgressKey}=await import("../src/native/preSignProgress.ts");
 const {preSignTeam,preSignChecklistKey}=await import("../../../lib/pre-sign/checks.ts");
 const second="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
 const scopes=[preSignTeam("men",id),preSignTeam("women",id),null];
 const keys=scopes.flatMap(team=>[nativePreSignProgressKey(id,team),nativePreSignProgressKey(second,team),preSignChecklistKey(team)]);
 assert.equal(new Set(keys).size,9);
 assert.ok(keys.every(Boolean));
 assert.match(web,/const storageKey=nativePreSignProgressKey\(owner,team\)\?\?preSignChecklistKey\(team\)/);
 assert.match(web,/<PreSignChecklist key=\{storageKey\} storageKey=\{storageKey\} team=\{team\} owner=\{owner\}\s*\/>/);
 assert.match(web,/disabled=\{!ready\|\|busy\}/);
});
