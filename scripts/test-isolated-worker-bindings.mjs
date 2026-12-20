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
