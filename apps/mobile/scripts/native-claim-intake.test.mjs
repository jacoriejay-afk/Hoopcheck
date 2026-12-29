import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {officialClaimEmail,nativeClaimEvidence,claimCacheCopy} from "../src/native/nativeClaimEvidence.ts";
test("native claim requires official email and verifies PDF/image bytes",async()=>{
 assert.equal(officialClaimEmail(" Manager@Club.Example "),"manager@club.example");
 for(const bad of ["x@gmail.com","x@@club.com","x@club","a b@club.com"])assert.equal(officialClaimEmail(bad),null);
 const pdf=new Uint8Array(16);pdf.set([37,80,68,70,45]);
 assert.equal((await nativeClaimEvidence(pdf.buffer,"application/pdf")).mime,"application/pdf");
 await assert.rejects(nativeClaimEvidence(pdf.buffer,"image/png"));await assert.rejects(nativeClaimEvidence(new ArrayBuffer(16),"application/pdf"));
 await assert.rejects(nativeClaimEvidence(new ArrayBuffer(10*1024*1024+1),"application/pdf"));
});
test("only app-created document-picker cache copies are deletable",()=>{
 const cache="file:///private/cache/";
 assert.equal(claimCacheCopy(cache+"DocumentPicker/one.pdf",cache),true);
 for(const uri of ["file:///private/Documents/one.pdf",cache+"other/one.pdf",cache+"DocumentPicker/../one.pdf",cache+"DocumentPicker/%2e%2e/one.pdf","content://provider/one"])assert.equal(claimCacheCopy(uri,cache),false);
});
test("native document intake remains separately gated and shares verified claim confirmation",()=>{
 const panel=readFileSync(new URL("../components/NativeClubClaim.tsx",import.meta.url),"utf8");
 assert.match(panel,/EXPO_PUBLIC_TEAM_HQ_NATIVE_CLAIM_ACCEPTED==="true"/);
 assert.match(panel,/directory==="women"&&!SCOPED/);
 assert.match(panel,/submitVerifiedClaim/);
 assert.match(panel,/client\.storage\.from\("profile-claim-proofs"\)\.upload/);
 assert.match(panel,/getDocumentAsync/);
 assert.doesNotMatch(panel,/service_role|SUPABASE_SERVICE_ROLE_KEY/);
 for(const path of ["../app/teams/[id].tsx","../app/womens/[id].tsx"])assert.match(readFileSync(new URL(path,import.meta.url),"utf8"),/<NativeClubClaim/);
});

test("club claims remain accessible in Overview without restoring Roster Research",()=>{
 for(const [path,gate] of [["../app/teams/[id].tsx","showRoster={!reviewMode&&nativeVerifiedRosterEnabled}"],["../app/womens/[id].tsx","showRoster={false}"]]){
  const screen=readFileSync(new URL(path,import.meta.url),"utf8");
  const overview=screen.indexOf('tab === "Overview" ? <>');
  const claim=screen.indexOf("<NativeClubClaim");
  assert.ok(overview>=0&&claim>overview&&claim<screen.indexOf("</> : null}",overview));
  assert.ok(screen.includes(gate));
  assert.doesNotMatch(screen,/<TeamRoster\b/);
 }
});
