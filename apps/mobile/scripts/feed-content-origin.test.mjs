import test from "node:test";
import assert from "node:assert/strict";
import {detectDeclaredImageAI,feedCaptionSignals,readFeedDisclosure,setFeedDisclosure} from "../../../lib/hoopfeed/content-origin.ts";
test("caption signals and author disclosure stay explicit",()=>{
 const body="Great game @player #basketball https://example.com";
 assert.deepEqual(feedCaptionSignals(body),{mentions:["@player"],hashtags:["#basketball"],links:1,disclosure:null});
 assert.equal(readFeedDisclosure(setFeedDisclosure(body,"edited")),"edited");
 assert.equal(readFeedDisclosure(setFeedDisclosure(setFeedDisclosure(body,"edited"),null)),null);
 assert.equal(readFeedDisclosure("#AIGenerated #AIEdited"),null);
 assert.throws(()=>setFeedDisclosure("x".repeat(2000),"generated"));
});
test("metadata signals are bounded to image metadata, not arbitrary pixels",()=>{
 const xmp=Buffer.from('<Iptc4xmpExt:DigitalSourceType>http://cv.iptc.org/newscodes/digitalsourcetype/trainedAlgorithmicMedia</Iptc4xmpExt:DigitalSourceType>');
 const jpeg=Buffer.concat([Buffer.from([255,216,255,225,(xmp.length+2)>>8,(xmp.length+2)&255]),xmp,Buffer.from([255,217])]);
 assert.equal(detectDeclaredImageAI(jpeg,"image/jpeg"),"generated");
 assert.equal(detectDeclaredImageAI(xmp,"image/jpeg"),null);
 assert.equal(detectDeclaredImageAI(jpeg,"video/mp4"),null);
 assert.equal(detectDeclaredImageAI(jpeg.subarray(0,12),"image/jpeg"),null);
});
