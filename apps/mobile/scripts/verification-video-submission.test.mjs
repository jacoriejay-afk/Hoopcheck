import assert from "node:assert/strict";
import {test} from "node:test";
import {parseVerificationUploadGrant,requestVerificationUpload,verificationStagingEndpoint} from "../src/native/verificationVideoSubmission.ts";
const owner="11111111-1111-4111-8111-111111111111",id="22222222-2222-4222-8222-222222222222",requestId="33333333-3333-4333-8333-333333333333";
const grant={reservationId:id,bucket:"native2-verification-staging",path:owner+"/"+id+".mp4",token:"signed.fixture",expiresIn:7200,state:"staging_only"};
test("grant must bind the private staging path to the current owner and reservation",()=>{
 assert.deepEqual(parseVerificationUploadGrant(grant,owner,"video/mp4"),{path:grant.path,token:grant.token});
 for(const bad of [{bucket:"native2-verification-videos"},{path:"other/file.mp4"},{state:"approved"},{token:"bad token"},{expiresIn:9999}])assert.throws(()=>parseVerificationUploadGrant({...grant,...bad},owner,"video/mp4"));
});
test("no request without explicit consent, bounded bytes and valid pending request",async()=>{
 const input={owner,requestId,contentType:"video/mp4",size:123,consent:true,token:"session",signal:new AbortController().signal};
 let calls=0;
 const fetcher=async(url,opts)=>{calls++;assert.equal(url,verificationStagingEndpoint);assert.equal(opts.redirect,"error");assert.equal(opts.headers.Authorization,"Bearer session");assert.deepEqual(JSON.parse(opts.body),{requestId,contentType:"video/mp4",size:123,consent:true});return {ok:true,redirected:false,url:verificationStagingEndpoint,json:async()=>grant};};
 for(const bad of [{consent:false},{size:0},{size:52428801},{requestId:"bad"}])await assert.rejects(requestVerificationUpload({...input,...bad},fetcher));
 assert.equal(calls,0);await requestVerificationUpload(input,fetcher);assert.equal(calls,1);
});

test("verification staging rejects a changed response URL and malformed session token",async()=>{
 const input={owner,requestId,contentType:"video/mp4",size:123,consent:true,token:"session",signal:new AbortController().signal};
 const valid={ok:true,redirected:false,url:verificationStagingEndpoint,json:async()=>grant};
 for(const response of [{...valid,redirected:true},{...valid,url:"https://other.example/upload"},{...valid,url:""}])await assert.rejects(requestVerificationUpload(input,async()=>response));
 for(const token of ["bad token","x".repeat(16385)])await assert.rejects(requestVerificationUpload({...input,token},async()=>{throw Error("unexpected request");}),/Upload unavailable/);
});
