import test from "node:test";import assert from "node:assert/strict";
import {feedVideoObjectPath,plausibleVideoHeader,inspectFeedVideoHeader,videoOriginHint} from "../../../lib/hoopfeed/video-source-review.ts";
const owner="11111111-1111-4111-8111-111111111111",file="22222222-2222-4222-8222-222222222222.mp4",reference="hoopfeed-private-videos/"+owner+"/"+file;
const header=Buffer.from([0,0,0,16,102,116,121,112,105,115,111,109,0,0,0,0]);
test("video sources must be exact owner-scoped upload paths and compatible containers",()=>{
 assert.equal(feedVideoObjectPath(owner,reference,"video/mp4"),owner+"/"+file);
 for(const path of [reference+"/extra",reference.replace(owner,"other"),reference.replace(".mp4",".mov"),reference.replace(file,"../"+file)])assert.equal(feedVideoObjectPath(owner,path,"video/mp4"),null);
 assert.equal(plausibleVideoHeader(header,"video/mp4"),true);assert.equal(plausibleVideoHeader(header,"video/webm"),false);
 const xml=Buffer.from('<DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</DigitalSourceType>'),box=Buffer.alloc(8);box.writeUInt32BE(xml.length+8);box.write("xml ",4);
 assert.equal(videoOriginHint(Buffer.concat([header,box,xml])),true);assert.equal(videoOriginHint(xml),false);
});
test("bounded authenticated range check never accepts a missing or unconfirmed object",async()=>{
 const input={owner,reference,type:"video/mp4",origin:"https://example.supabase.co",key:"fixture"};
 const valid=await inspectFeedVideoHeader(input,async(url,init)=>{assert.equal(url.origin,"https://example.supabase.co");assert.equal(init.redirect,"error");assert.equal(init.headers.Range,"bytes=0-65535");return new Response(header,{status:206,headers:{"Content-Range":"bytes 0-15/16","Content-Type":"video/mp4"}});});
 assert.deepEqual(valid,{state:"valid_header",size:16,originHint:false});
 assert.deepEqual(await inspectFeedVideoHeader(input,async()=>new Response(null,{status:404})),{state:"invalid"});
 assert.deepEqual(await inspectFeedVideoHeader(input,async()=>new Response(header,{status:200})),{state:"unavailable"});
 assert.deepEqual(await inspectFeedVideoHeader({...input,reference:reference+"/x"},async()=>{throw Error("unexpected fetch");}),{state:"invalid"});
});
