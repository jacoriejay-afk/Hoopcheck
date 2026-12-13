import test from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";import {hoopCamReelSourceEligible} from "../src/native/reelSubmissionReceipts.ts";
const valid={durationSeconds:60,sizeBytes:1024,contentType:"video/mp4",watermarkApplied:true,endCardApplied:true};
test("HoopCam Reel preflight counts the final branded video duration",()=>{
 assert.equal(hoopCamReelSourceEligible(valid),true);
 for(const change of [{durationSeconds:60.01},{durationSeconds:NaN},{durationSeconds:0},{sizeBytes:50*1024*1024+1},{contentType:"video/quicktime"},{watermarkApplied:false},{endCardApplied:false}])assert.equal(hoopCamReelSourceEligible({...valid,...change}),false);
});
test("Reel handoff keeps community consent separate from submission consent",()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 const studio=read("../components/PrivateVideoCapture.tsx"),publisher=read("../components/HoopCamFeedPublisher.tsx"),panel=read("../app/account/reel-submissions.tsx");
 assert.match(studio,/pathname:"\/account\/reel-submissions"/);
 assert.match(publisher,/reel&&!sourceConsent/);
 assert.match(publisher,/sendWithPublicationReceipt/);
 assert.doesNotMatch(publisher,/requestReelSubmissions\(/);
 assert.match(panel,/op.action==="submit"&&\(!consent\|\|!canCreate\)/);
});
