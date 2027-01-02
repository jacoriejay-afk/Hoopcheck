import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import test from "node:test";
const runner=await readFile(new URL("./qualify-storage-reel-delivery.mjs",import.meta.url),"utf8");
test("records only non-secret recovery identity before the one Auth creation",()=>{
 const intent=runner.indexOf('console.log("SYNTHETIC_VIEWER_CREATE_INTENT ');
 const create=runner.indexOf("admin.auth.admin.createUser(");
 assert.ok(intent>=0&&create>intent);
 const line=runner.slice(intent,runner.indexOf("\n",intent));
 assert.match(line,/marker:grantId,email/);
 assert.doesNotMatch(line,/password|token|key/i);
 assert.equal(runner.split("admin.auth.admin.createUser(").length,2);
});
test("ambiguous Auth creation still holds cleanup and never retries",()=>{
 assert.match(runner,/else if\(createAttempt\)cleanup=false/);
 assert.match(runner,/if\(!ok\|\|!cleanup\)process.exitCode=1/);
});


test("holds all viewer mutations until route shutdown is confirmed",()=>{
 const fin=runner.slice(runner.indexOf("finally{"));
 const stop=fin.indexOf("const routeStopped=await stopRoute()");
 const hold=fin.indexOf("if(!routeStopped)");
 const retire=fin.indexOf("}else{",hold);
 const restore=fin.indexOf("if(ownerRenewAttempt)",retire);
 assert.ok(stop>=0&&hold>stop&&retire>hold&&restore>retire);
 const held=fin.slice(hold,retire), cleanup=fin.slice(retire,restore);
 assert.match(held,/cleanup=false/);
 assert.match(held,/SYNTHETIC_VIEWER_HELD_BINDING/);
 assert.doesNotMatch(held,/signOut|\.delete\(/);
 for(const mutation of ["login.auth.signOut","admin.from(\"follow_relationships\").delete","admin.from(\"subscriptions\").delete"]){
  assert.ok(cleanup.includes(mutation));
  assert.equal(fin.indexOf(mutation),retire+cleanup.indexOf(mutation));
 }
 assert.match(runner,/return !alive\(\)/);
});
