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


test("requires confirmed route shutdown before reporting cleanup success",()=>{
 assert.match(runner,/if\(!await stopRoute\(\)\)cleanup=false/);
 assert.match(runner,/return !alive\(\)/);
 assert.ok(runner.indexOf("if(!await stopRoute())")<runner.indexOf("if(login){"));
});
