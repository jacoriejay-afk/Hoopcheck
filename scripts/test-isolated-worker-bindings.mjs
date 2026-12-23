import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {isolatedProjectRef as ref,isolatedProjectOrigin as origin,isolatedWorkerBindingMatches as matches} from "../lib/server/isolated-worker-project.mjs";
const old="vcprqpjkyubzzcjatdpx",prod="ucbdceaieyenljcwlhnj";
const key=(target,role="service_role")=>"e30."+Buffer.from(JSON.stringify({ref:target,role})).toString("base64url")+".fixture";
const files=[
 ["private-chat-push-worker.yml","HOOPCHECK_PUSH_ISOLATED_RUN_ENABLED"],
 ["account-deletion-private-worker.yml","HOOPCHECK_ACCOUNT_DELETION_ISOLATED_RUN_ENABLED"],
 ["account-export-private-worker.yml","HOOPCHECK_ACCOUNT_EXPORT_ISOLATED_RUN_ENABLED"],
 ["reviewed-reel-isolated-worker.yml","HOOPCHECK_REEL_ISOLATED_RUN_ENABLED"],
 ["hoopgroups-auto-moderation-isolated.yml","HOOPGROUPS_ISOLATED_AUTO_MODERATION_RUN_ALLOWED"],
];
test("all five worker workflows pin the healthy replacement and preserve separate explicit authorization",()=>{
 for(const [path,gate] of files){
  const yaml=readFileSync(new URL("../.github/workflows/"+path,import.meta.url),"utf8");
  assert.ok(yaml.includes("github.ref == 'refs/heads/main'"),path);
  assert.ok(yaml.includes("vars.HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF == '"+ref+"'"),path);
  assert.ok(yaml.includes("vars."+gate+" == 'true'"),path);
  assert.ok(yaml.includes(origin),path);
  assert.ok(!yaml.includes(old),path);
  if(path.includes("account-")||path==="private-chat-push-worker.yml")assert.ok(yaml.includes("https://"+prod+".supabase.co"),path);
  else assert.ok(!yaml.includes(prod),path);
 }
});
test("retired, production, mismatched, malformed and non-service keys fail before network access",()=>{
 assert.equal(matches(origin,ref,key(ref)),true);
 for(const config of [
 [origin,old,key(ref)],[origin,undefined,key(ref)],[origin,ref,key(old)],[origin,ref,key(prod)],[origin,ref,key(ref,"authenticated")],[origin,ref,"opaque"],[origin,ref,"e30.invalid.fixture"],[origin+"/",ref,key(ref)],["https://"+prod+".supabase.co",ref,key(ref)],["https://"+old+".supabase.co",ref,key(ref)]
 ])assert.equal(matches(...config),false);
});

// Credential names, not their values, are tested. Missing isolated secrets must never select the legacy production name.
test("push worker selects the fresh isolated credential name without fallback and preserves production secret",()=>{
 const yaml=readFileSync(new URL("../.github/workflows/private-chat-push-worker.yml",import.meta.url),"utf8");
 const serviceLines=yaml.split("\n").filter(line=>line.trim().startsWith("SUPABASE_SERVICE_ROLE_KEY:"));
 const selector="${{ secrets[inputs.target == 'isolated' && 'PUSH_ISOLATED_SERVICE_ROLE_KEY_V2' || 'PUSH_PRIVATE_SERVICE_ROLE_KEY'] }}";
 assert.equal(serviceLines.length,2);
 for(const line of serviceLines) assert.equal(line.trim(),"SUPABASE_SERVICE_ROLE_KEY: "+selector);
 assert.ok(!yaml.includes("secrets.PUSH_PRIVATE_SERVICE_ROLE_KEY"));
 assert.ok(yaml.includes("inputs.target == 'isolated' && 'hoopcheck-push-isolated' || 'hoopcheck-push-production'"));
 assert.ok(yaml.includes("vars.HOOPCHECK_PUSH_PRODUCTION_SCHEDULE_ENABLED == 'true'"));
});

test("push schedule stays inside the ten-minute notification freshness boundary",()=>{
 const yaml=readFileSync(new URL("../.github/workflows/private-chat-push-worker.yml",import.meta.url),"utf8");
 const cron=[...yaml.matchAll(/^\s+- cron: '([0-9,]+) \* \* \* \*'$/gm)];
 assert.equal(cron.length,1,"one hourly schedule, not overlapping triggers");
 const minutes=cron[0][1].split(",").map(Number);
 assert.equal(new Set(minutes).size,minutes.length,"no duplicate minute");
 assert.ok(minutes.every((x,i)=>Number.isInteger(x)&&x>=0&&x<60&&x%5===3&&(i===0||x>minutes[i-1])),"offset away from the hour boundary; sorted unique minutes");
 const gaps=minutes.map((x,i)=>(i===minutes.length-1?minutes[0]+60:minutes[i+1])-x);
 assert.ok(Math.max(...gaps)<=5,"nominal five-minute cadence including hour rollover; never widen freshness");
 const sql=readFileSync(new URL("../supabase/migrations/20261222110300_private_chat_push_foundation.sql",import.meta.url),"utf8");
 assert.ok(sql.includes("n.created_at>now()-interval '10 minutes'"),"existing freshness retained");
 assert.ok(yaml.includes("cancel-in-progress: false"),"existing single-flight worker preserved");
 assert.ok(yaml.includes("vars.HOOPCHECK_PUSH_PRODUCTION_RUN_ENABLED == 'true'")&&yaml.includes("vars.HOOPCHECK_PUSH_PRODUCTION_SCHEDULE_ENABLED == 'true'"));
 assert.ok(yaml.includes("node scripts/run-private-chat-push.mjs receipt\n          node scripts/run-private-chat-push.mjs send"),"existing receipt/send ordering preserved");
});
