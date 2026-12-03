import assert from "node:assert/strict";
import {test} from "node:test";
import {createVerificationSandbox,verificationSandboxArgs} from "./verification-video-sandbox.mjs";
const image="local/verification@sha256:"+"a".repeat(64);
const name="hoopcheck-verification-11111111-1111-4111-8111-111111111111";
test("sandbox requires a pinned local image and denies mutable tags and invalid media",()=>{
 assert.throws(()=>createVerificationSandbox({image}));
 assert.throws(()=>createVerificationSandbox({image:"local:latest",enabled:true}));
 for(const type of ["video/webm","image/png"])assert.throws(()=>verificationSandboxArgs(image,name,type,100));
 assert.throws(()=>verificationSandboxArgs(image,name,"video/mp4",52428801));
 const args=verificationSandboxArgs(image,name,"video/mp4",100);
 for(const expected of ["--pull=never","--network=none","--read-only","--cap-drop=ALL","--security-opt=no-new-privileges","--memory=768m","--cpus=1","--user=65532:65532"])assert.ok(args.includes(expected));
 for(const forbidden of ["--privileged","--volume","--mount","--env","-v","-e"])assert.ok(!args.includes(forbidden));
});
test("sandbox passes only bytes and fixed media arguments, always cleans up",async()=>{
 for(const fail of [false,true]){
  const calls=[];
  const validate=createVerificationSandbox({image,enabled:true,run:(cmd,args,opts)=>{
   assert.equal(cmd,"docker");calls.push(args);
   if(args[0]==="rm")return "";
   assert.equal(opts.input.toString(),"test");assert.equal(opts.timeout,100000);
   if(fail)throw Error("private diagnostic");
   return '{"sha256":"fixture"}';
  }});
  if(fail)await assert.rejects(validate(Buffer.from("test"),"video/mp4",4),/unavailable/);
  else assert.deepEqual(await validate(Buffer.from("test"),"video/mp4",4),{sha256:"fixture"});
  assert.equal(calls.length,2);assert.equal(calls[1][0],"rm");assert.equal(calls[1][2],calls[0][calls[0].indexOf("--name")+1]);
 }
});
