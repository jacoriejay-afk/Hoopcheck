import {test} from "node:test";
import assert from "node:assert/strict";
import {validateBrowserClips,reorderBrowserClips,browserReelMime} from "../../../lib/hoopreels/browser-segment-policy.ts";
const a={id:"a",size:1000,duration:90,start:20,end:40},b={id:"b",size:2000,duration:45,start:5,end:35};
test("browser clips enforce selected duration, byte, count and ordering bounds",()=>{
 assert.equal(validateBrowserClips([a,b],2).length,2);assert.deepEqual(reorderBrowserClips([a,b],1,-1),[b,a]);
 for(const clips of [[a,a],[a,{...b,end:46}],[a,{...b,start:-1}],[a,{...b,start:NaN}],[a,{...b,start:34.9}],[a,{...b,size:50*1024*1024}],[a,{...b,duration:100,end:55}]])assert.throws(()=>validateBrowserClips(clips,2));
});
test("browser format negotiation fails closed for unsupported recording",()=>{
 assert.equal(browserReelMime(m=>m==="video/webm;codecs=vp8,opus"),"video/webm;codecs=vp8,opus");assert.equal(browserReelMime(()=>false),null);
});

test("single-clip trim accepts a valid range but rejects an empty export",()=>{
 assert.equal(validateBrowserClips([a],1).length,1);assert.throws(()=>validateBrowserClips([],1));
});
