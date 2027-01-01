import test from "node:test";
import assert from "node:assert/strict";
import {readJsonResponse,ResponseContractError} from "./http-response.mjs";
import {factorCredentials,totp} from "./mfa.mjs";

const id="11111111-2222-4333-8444-555555555555";
const secret="JBSWY3DPEHPK3PXP";
const json=value=>new Response(JSON.stringify(value),{headers:{"content-type":"application/json"}});
const code=expected=>error=>error instanceof ResponseContractError&&error.code===expected;

test("reads the direct Supabase enrollment shape with a large QR SVG",async()=>{
 const result=await readJsonResponse(json({id,type:"totp",totp:{secret,qr_code:"<svg>"+"x".repeat(700000)+"</svg>"}}),4*1024*1024);
 assert.deepEqual(factorCredentials(result),{id,secret});
 assert.match(totp(secret,30000),/^[0-9]{6}$/);
});
test("keeps the response bound and rejects malformed or missing bodies",async()=>{
 await assert.rejects(readJsonResponse(json({qr_code:"x".repeat(100)}),32),code("response_too_large"));
 await assert.rejects(readJsonResponse(new Response("not json"),100),code("response_json"));
 await assert.rejects(readJsonResponse({body:null},100),code("response_body_missing"));
 await assert.rejects(readJsonResponse(json({}),0),code("response_limit"));
});
test("reports stream failures without exposing response content",async()=>{
 const body=new ReadableStream({start(controller){controller.error(Error("private payload"));}});
 await assert.rejects(readJsonResponse({body},100),error=>code("response_read")(error)&&!error.message.includes("private"));
});
test("accepts supported SDK envelopes and rejects invalid factors",()=>{
 for(const value of [{id,totp:{secret}},{data:{id,totp:{secret}}},{factor:{id,totp:{secret}}}]){
  assert.deepEqual(factorCredentials(value),{id,secret});
 }
 assert.throws(()=>factorCredentials({id,totp:{secret:"invalid!"}}));
});
