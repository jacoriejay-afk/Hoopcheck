import test from "node:test";
import assert from "node:assert/strict";
import {cameraTimelineDrag,cameraTimelineDuration,cameraTimelinePoint} from "../src/native/hoopCamTimeline.ts";

const trim={startMs:1000,endMs:9000};
test("trim handles cannot cross or export less than half a second",()=>{
 assert.deepEqual(cameraTimelineDrag("start",300,300,10000,trim,0).trim,{startMs:8500,endMs:9000});
 assert.equal(cameraTimelineDrag("end",-300,300,10000,trim,0).trim.endMs,1500);
 assert.equal(cameraTimelineDrag("start",-300,300,10000,trim,0).trim.startMs,0);
 assert.equal(cameraTimelineDrag("end",300,300,10000,trim,0).trim.endMs,10000);
});
test("scrubbing does not change the trim receipt",()=>{
 assert.deepEqual(cameraTimelineDrag("playhead",150,300,10000,trim,3000),{trim,playhead:8000});
});
test("missing player metadata or layout cannot commit invalid media times",()=>{
 assert.equal(cameraTimelineDuration(Infinity),0);
 assert.equal(cameraTimelineDuration(65),60000);
 assert.equal(cameraTimelinePoint(NaN,10000),0);
 assert.equal(cameraTimelineDrag("playhead",0,0,10000,trim,3000).playhead,3000);
});
