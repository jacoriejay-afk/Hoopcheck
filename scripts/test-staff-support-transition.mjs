import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import ts from "typescript";
const compile=path=>ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{
 compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022},
}).outputText;
const correction={};new Function("exports",compile("../apps/mobile/src/native/dataCorrection.ts"))(correction);
const library={};new Function("require","exports",compile("../lib/staff-support-transition.ts"))(name=>{
 assert.ok(name.endsWith("/dataCorrection"));return correction;
},library);
const {confirmStaffSupportTransition}=library;
const id="11111111-1111-4111-8111-111111111111",now="2026-12-14T12:00:00Z";
const row={id,status:"resolved",updated_at:now,resolved_at:now};
function fixture({receipt=true,actual=row,denyVerify=0}={}){
 let checks=0,reads=0,writes=0;
 return {counts:()=>[checks,writes,reads],deps:{
  verify:async()=>{if(++checks===denyVerify)throw Error("Session changed");},
  write:async()=>{writes++;return {data:receipt,error:null};},
  read:async()=>{reads++;return {data:actual,error:null};},
 }};
}
test("a null or false status receipt is not confirmation even if an old row is already resolved",async()=>{
 for(const receipt of [null,false,"true"]){
  const f=fixture({receipt});
  await assert.rejects(confirmStaffSupportTransition(id,"resolved",f.deps),/receipt unavailable/);
  assert.deepEqual(f.counts(),[2,1,0]);
 }
});
test("confirmation requires exact status, timestamps and initiating staff session",async()=>{
 await confirmStaffSupportTransition(id,"resolved",fixture().deps);
 await confirmStaffSupportTransition(id,"waiting_on_user",fixture({actual:{...row,status:"waiting_on_user",resolved_at:null}}).deps);
 for(const actual of [{...row,id:"foreign"},{...row,status:"open"},{...row,resolved_at:null},{...row,updated_at:null}]){
  await assert.rejects(confirmStaffSupportTransition(id,"resolved",fixture({actual}).deps),/unconfirmed/);
 }
 for(const denyVerify of [1,2,3])await assert.rejects(confirmStaffSupportTransition(id,"resolved",fixture({denyVerify}).deps),/Session changed/);
});
