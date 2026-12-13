import test from "node:test";import assert from "node:assert/strict";
import {parseVisualReview,reviewFeedImage} from "../../../lib/hoopfeed/visual-review.ts";
import {hasSourceReviewDisclosure,setSourceReviewDisclosure} from "../../../lib/hoopfeed/content-origin.ts";
const result=signal=>({status:"completed",output:[{type:"message",role:"assistant",content:[{type:"output_text",text:JSON.stringify({signal})}]}]});
test("visual triage accepts only advisory outcomes",()=>{
 for(const signal of ["review","uncertain","no_signal"])assert.equal(parseVisualReview(result(signal)),signal);
 for(const body of [result("authentic"),result("AI-generated"),{...result("review"),status:"incomplete"},null,{status:"completed",output:[]}])assert.equal(parseVisualReview(body),"unavailable");
 assert.equal(hasSourceReviewDisclosure(setSourceReviewDisclosure("Basketball",true)),true);
 assert.equal(hasSourceReviewDisclosure(setSourceReviewDisclosure("#SourceReviewed",false)),false);
});
test("visual provider receives bounded image data and explicit config",async()=>{
 const image=new File([new Uint8Array([1,2,3])],"test.jpg",{type:"image/jpeg"});
 let calls=0;const mock=async(url,options)=>{calls++;assert.equal(url,"https://api.openai.com/v1/responses");const body=JSON.parse(options.body);assert.equal(body.store,false);assert.equal(body.text.format.strict,true);assert.match(body.input[0].content[0].image_url,/^data:image\/jpeg;base64,/);return new Response(JSON.stringify(result("review")));};
 assert.equal(await reviewFeedImage(image,{key:"",model:""},mock),"unavailable");assert.equal(calls,0);
 assert.equal(await reviewFeedImage(image,{key:"fixture",model:"fixture-model"},mock),"review");assert.equal(calls,1);
 assert.equal(await reviewFeedImage(image,{key:"fixture",model:"fixture-model"},async()=>new Response("bad",{status:503})),"unavailable");
});
