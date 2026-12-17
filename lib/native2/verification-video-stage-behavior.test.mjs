import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import ts from "typescript";
import vm from "node:vm";

const compile=source=>ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const source=readFileSync(new URL("../../app/api/native2/verification-video-stage/route.ts",import.meta.url),"utf8");
const routeModule={exports:{}};
vm.runInNewContext(compile(source),{module:routeModule,exports:routeModule.exports,process:{env:{NATIVE2_VERIFICATION_VIDEO_STAGING_ENABLED:"true"}},require(name){
 assert.equal(name,"next/server","Retired submissions never reach storage, auth or a reservation RPC.");
 return {NextResponse:{json:(body,options)=>({body,status:options.status,headers:options.headers})}};
}});
test("retired verification video rejects old clients even with the legacy flag",()=>{
 const reply=routeModule.exports.POST(new Request("https://fixture.invalid",{method:"POST",headers:{authorization:"Bearer fixture"},body:"{}"}));
 assert.equal(reply.status,410);
 assert.equal(reply.headers["Cache-Control"],"private, no-store");
 assert.equal(reply.body.token,undefined);
});
test("historical verification Review and download routes are not retired",()=>{
 for(const path of ["verification-video-download","verification-video-review"]){
  const historical=readFileSync(new URL("../../app/api/native2/"+path+"/route.ts",import.meta.url),"utf8");
  assert.match(historical,/export (?:async )?function (POST|GET)/);
  assert.doesNotMatch(historical,/Verification Video has been retired/);
 }
});
