import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {approvedHighlightCollection,parseReelSubmissions,reelProgressLabel} from "../src/native/reelSubmissionReceipts.ts";
const row=(n,progress,state="pending_review")=>({post_id:`11111111-1111-4111-8111-${String(n).padStart(12,"0")}`,caption:`Fixture ${n}`,created_at:"2026-12-01T00:00:00Z",state,...(progress===undefined?{}:{progress})});
test("private highlight collection includes only explicitly approved submissions",()=>{
 const rows=parseReelSubmissions([row(1,"approved_held"),row(2,"publication_eligible"),row(3,"human_review"),row(4,"processing"),row(5,undefined),row(6,"eligible","eligible")]);
 assert.deepEqual(approvedHighlightCollection(rows),rows.slice(0,2));
 assert.equal(rows.length,6);
 assert.match(reelProgressLabel(rows[0]),/publication on hold/);
 assert.match(reelProgressLabel(rows[1]),/playback subject to availability/);
});
test("withdrawn, revoked, rejected and inaccessible sources do not count as highlights",()=>{
 assert.deepEqual(approvedHighlightCollection(parseReelSubmissions([row(1,"withdrawn","withdrawn"),row(2,"revoked"),row(3,"unavailable"),row(4,"rejected")])),[]);
 assert.throws(()=>parseReelSubmissions([row(1,"approved_held","withdrawn")]));
});
test("collection never imports a playback URL or unrecognized publication claim",()=>{
 assert.throws(()=>parseReelSubmissions([{...row(1,"approved_held"),video_url:"https://private.invalid/video"}]));
 assert.throws(()=>parseReelSubmissions([row(1,"published")]));
});
test("an empty or unavailable list is not evidence of an approved highlight",()=>{
 assert.deepEqual(approvedHighlightCollection(parseReelSubmissions([])),[]);
 assert.throws(()=>parseReelSubmissions(null));
});
test("the 50-row contract and distinct source IDs remain enforced",()=>{
 const records=Array.from({length:50},(_,i)=>row(i,"approved_held"));
 assert.equal(approvedHighlightCollection(parseReelSubmissions(records)).length,50);
 assert.throws(()=>parseReelSubmissions([...records,row(51,"approved_held")]));
 assert.throws(()=>parseReelSubmissions([records[0],records[0]]));
});
test("both screens use the existing owner-authorized data and expose withdrawal",()=>{
 const native=readFileSync(new URL("../app/account/reel-submissions.tsx",import.meta.url),"utf8");
 const web=readFileSync(new URL("../../../app/reel-submissions/ReelWorkspace.tsx",import.meta.url),"utf8");
 for(const screen of [native,web]){
  assert.match(screen,/approvedHighlightCollection\(rows\)/);
  assert.match(screen,/My approved highlights · Private/);
  assert.match(screen,/not your complete video history/);
  assert.match(screen,/setRows\(null\);setApprovedOnly\(false\)/);
  assert.match(screen,/Withdraw Reel submission/);
  assert.doesNotMatch(screen,/useVideoPlayer|video_url|AsyncStorage|\.from\(/);
 }
 assert.match(native,/requestReelSubmissions\(supabase,owner,op,c\.signal,nativeReelSubmissionsEnabled\|\|pilot,pilot\)/);
 assert.match(native,/const pilot=Boolean\(!nativeReelSubmissionsEnabled&&active&&!offline&&account\?\.user\.accountType==="player"&&account\.user\.id===pilotOwner\)/);
 assert.match(native,/account&&active&&!offline&&\(pilot\|\|\(nativeReelSubmissionsEnabled&&\(account\.user\.accountType==="player"\|\|account\.user\.id===creatorOwner\)\)\)/);
 assert.match(web,/VerifiedAccountBoundary/);
 assert.match(web,/assertCurrentScope\(scope!\)/);
});
