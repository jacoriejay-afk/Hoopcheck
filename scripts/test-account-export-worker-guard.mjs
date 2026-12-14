import test from "node:test";
import assert from "node:assert/strict";
import { exportWorkerOrigin, validExportInventoryResult } from "../lib/server/account-export-worker-guard.mjs";
test("export worker validates a project-bound Supabase origin before sending credentials",()=>{
 const ref="aaaaaaaaaaaaaaaaaaaa", url="https://"+ref+".supabase.co";
 assert.equal(exportWorkerOrigin(url+"/",ref),url);
 for(const wrong of [undefined,"http://"+ref+".supabase.co",url+".example.test",url+"@example.test",url+"/rest",url+"?secret=x","https://bbbbbbbbbbbbbbbbbbbb.supabase.co"])
   assert.equal(exportWorkerOrigin(wrong,ref),null);
 assert.equal(exportWorkerOrigin(url,undefined),null);
});
test("media inventory cannot claim readiness from malformed counts or extra data",()=>{
 assert.equal(validExportInventoryResult({status:"prepared",discovered_count:2}),true);
 assert.equal(validExportInventoryResult({status:"disabled",discovered_count:0}),true);
 assert.equal(validExportInventoryResult({status:"review_required",discovered_count:0}),true);
 for(const value of [null,{status:"review_required",discovered_count:1},{status:"prepared",discovered_count:10001},{status:"idle",discovered_count:1},{status:"prepared",discovered_count:-1},{status:"prepared",discovered_count:"2"},{status:"prepared",discovered_count:2,job_id:"unexpected"}])
   assert.equal(validExportInventoryResult(value),false);
});
