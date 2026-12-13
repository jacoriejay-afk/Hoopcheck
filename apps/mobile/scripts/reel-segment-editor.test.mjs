import {test} from "node:test";
import assert from "node:assert/strict";
import {validateReelSegments,moveReelSegment,parseReelJoinReceipt} from "../src/native/reelSegmentPolicy.ts";
const a={uri:"file:///cache/a.mp4",durationMs:10000,size:1000},b={uri:"file:///cache/b.mov",durationMs:20000,size:2000};
const output="file:///cache/hoopcheck-reel-fixture.mp4";
const receipt={uri:output,sources:[a.uri,b.uri],durationMs:30000,sizeBytes:2000,contentType:"video/mp4"};
test("segment order, count, bytes, duration and distinct source bounds",()=>{
 assert.deepEqual(moveReelSegment([a,b],1,-1),[b,a]);assert.deepEqual(moveReelSegment([a,b],0,-1),[a,b]);
 assert.equal(validateReelSegments([a,b],2).length,2);
 for(const clips of [[a],[a,a],[a,{...b,durationMs:51000}],[a,{...b,size:50*1024*1024}],[a,{...b,uri:"https://invalid.example/a.mp4"}]])assert.throws(()=>validateReelSegments(clips,2));
});
test("native export receipt binds exact ordered sources, destination, bytes and duration",()=>{
 assert.deepEqual(parseReelJoinReceipt(receipt,[a,b],output),{uri:output,size:2000,durationMs:30000,type:"video/mp4",name:"video.mp4"});
 for(const bad of [{...receipt,sources:[b.uri,a.uri]},{...receipt,uri:a.uri},{...receipt,durationMs:61000},{...receipt,durationMs:29000},{...receipt,sizeBytes:0},{...receipt,secret:"no"}])assert.throws(()=>parseReelJoinReceipt(bad,[a,b],output));
});
