import assert from "node:assert/strict";
import test from "node:test";
import {classifyReviewedVideoScan} from "../lib/hoopreels/reviewed-video-scan.mjs";

const completeScan = () => ({status:"completed",outputs:{
 exceeds_threshold:false, max_scores:{sexual:0.1,violence:0.1},
 thumbnail_moderation:{status:"completed"}, thumbnail_scores:[{time:0,sexual:0.1,violence:0.1}],
 transcript_moderation:{status:"skipped",skip_reason:"no_ready_text_track"},transcript_scores:[]
}});
const scanCases = [
 ["visual evidence only is not transcript clearance", x=>x, "visual_only"],
 ["completed visual and caption scan", x=>{x.outputs.transcript_moderation={status:"completed"};x.outputs.transcript_scores=[{start_time:0,end_time:1,sexual:0.1,violence:0.1}];return x;}, "visual_and_transcript"],
 ["provider flag can never become clean", x=>{x.outputs={exceeds_threshold:true};return x;}, "flagged"],
 ["failed visual scan blocks", x=>{x.outputs.thumbnail_moderation.status="failed";return x;}, "hold"],
 ["no samples blocks", x=>{x.outputs.thumbnail_scores=[];return x;}, "hold"],
 ["contradictory violence score blocks", x=>{x.outputs.thumbnail_scores[0].violence=0.9;return x;}, "hold"],
 ["failed caption scan blocks", x=>{x.outputs.transcript_moderation.status="failed";return x;}, "hold"],
 ["processing is not approval", x=>{x.status="running";return x;}, "pending"]
];
for (const [name, edit, expected] of scanCases) test(name, () => assert.equal(classifyReviewedVideoScan(edit(completeScan())), expected));
