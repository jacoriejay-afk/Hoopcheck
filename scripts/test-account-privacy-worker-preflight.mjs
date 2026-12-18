import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {exportWorkerOrigin,validExportInventoryResult} from "../lib/server/account-export-worker-guard.mjs";

const asyncFunction=Object.getPrototypeOf(async function(){}).constructor;
const ref="a".repeat(20), url="https://"+ref+".supabase.co";
const key=claims=>"e30."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".dGVzdA";
const correct=key({role:"service_role",ref});
const env={
  NEXT_PUBLIC_SUPABASE_URL:url,
  ACCOUNT_EXPORT_WORKER_ENABLED:"true", ACCOUNT_EXPORT_EXPECTED_PROJECT_REF:ref, SUPABASE_SERVICE_ROLE_KEY:correct,
  ACCOUNT_DELETION_WORKER_ENABLED:"true", ACCOUNT_DELETION_EXPECTED_PROJECT_REF:ref,
  ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:correct, ACCOUNT_DELETION_APPROVED_POLICY_VERSION:"reviewed-fixture",
};
const scope={policyVersion:"reviewed-fixture"};
async function run(lane,args,{envPatch={},registered=scope}={}) {
  const source=readFileSync(new URL(`./run-account-${lane}-worker.mjs`,import.meta.url),"utf8")
    .replace(/^import .*;\s*$/gm,"");
  const fn=asyncFunction("createClient","exportWorkerOrigin","validExportInventoryResult","createProductionDeletionTick","productionDeletionScope","process","console",source);
  let initialized=0;
  const disallowed=()=>{initialized++;throw Error("would construct a worker");};
  const proc={argv:["node","worker",...args],env:{...env,...envPatch}};
  const lines=[];
  const logger={log:m=>lines.push(m),error:m=>lines.push(m)};
  await fn(disallowed,exportWorkerOrigin,validExportInventoryResult,disallowed,registered,proc,logger);
  assert.equal(initialized,0,"config check or typo must never enter the job path");
  assert.equal(lines.length,1);
  assert.ok(!lines[0].includes(correct) && !lines[0].includes(url),"never print key or endpoint");
  return [proc.exitCode??0,lines[0]];
}
const expected=(lane,status,exit)=>[exit,`account_${lane}_worker_preflight: ${status}`];
test("both armed workers reject all unsupported arguments without touching their queues",async()=>{
 for(const lane of ["export","deletion"])for(const args of [["--check"],["--check-config","extra"],["unknown"]])
  assert.deepEqual(await run(lane,args),expected(lane,"unsupported_arguments",2));
});
test("both check-config lanes are offline and reject unarmed, wrong-project and wrong-role configuration",async()=>{
 for(const lane of ["export","deletion"]){
  const flag=`ACCOUNT_${lane.toUpperCase()}_WORKER_ENABLED`;
  const keyVar=lane==="export"?"SUPABASE_SERVICE_ROLE_KEY":"ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY";
  for(const [envPatch,status,exit] of [
   [{}, "config_checked_network_not_run",0],
   [{[flag]:"false"},"worker_not_armed",2],
   [{NEXT_PUBLIC_SUPABASE_URL:url+"/other"},"project_url",2],
   [{[keyVar]:""},"missing_service_role_key",2],
   [{[keyVar]:key({ref,role:"anon"})},"service_key_role",2],
   [{[keyVar]:key({role:"service_role",ref:"b".repeat(20)})},"service_key_project",2],
  ])assert.deepEqual(await run(lane,["--check-config"],{envPatch}),expected(lane,status,exit));
 }
});
test("deletion config check requires the approved policy to match an explicitly registered scope",async()=>{
 assert.deepEqual(await run("deletion",["--check-config"],{registered:null}),expected("deletion","reviewed_scope_missing",2));
 assert.deepEqual(await run("deletion",["--check-config"],{envPatch:{ACCOUNT_DELETION_APPROVED_POLICY_VERSION:"unapproved"}}),expected("deletion","policy_binding_mismatch",2));
});
