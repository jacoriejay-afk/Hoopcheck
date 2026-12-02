import assert from "node:assert/strict";
import {test} from "node:test";
import {createHash} from "node:crypto";
import {createVerificationSafetySandbox} from "./verification-video-safety.mjs";
const image="local/scanner@sha256:"+"b".repeat(64);
const bytes=Buffer.from("synthetic fixture"),sha256=createHash("sha256").update(bytes).digest("hex");
const clear={sha256,malware:"clear",content:"clear",complete:true};
test("screening is disabled by default and rejects unpinned images",()=>{
 assert.throws(()=>createVerificationSafetySandbox({image}));
 assert.throws(()=>createVerificationSafetySandbox({image:"local/scanner:latest",enabled:true}));
});
test("only complete independent digest-bound clearance is accepted",async()=>{
 for(const result of [clear,{...clear,sha256:"wrong"},{...clear,content:"unknown"},{...clear,malware:"blocked"},{...clear,complete:false},null]){
  const calls=[];
  const screen=createVerificationSafetySandbox({image,enabled:true,run:(cmd,args,opts)=>{
   calls.push(args);assert.equal(cmd,"docker");if(args[0]==="rm")return "";
   assert.deepEqual(opts.input,bytes);
   for(const flag of ["--network=none","--read-only","--pull=never","--cap-drop=ALL","--user=65532:65532"])assert.ok(args.includes(flag));
   for(const flag of ["--privileged","--mount","--volume","--env"])assert.ok(!args.includes(flag));
   return JSON.stringify(result);
  }});
  if(result===clear)assert.deepEqual(await screen(bytes,sha256),{cleared:true,sha256});
  else await assert.rejects(screen(bytes,sha256),/unavailable/);
  assert.equal(calls.length,2);assert.equal(calls[1][0],"rm");
 }
});
test("incorrect digest stops before any scanner invocation",async()=>{
 const screen=createVerificationSafetySandbox({image,enabled:true,run:()=>{assert.fail("scanner should not run");}});
 await assert.rejects(screen(bytes,"a".repeat(64)),/unavailable/);
});
