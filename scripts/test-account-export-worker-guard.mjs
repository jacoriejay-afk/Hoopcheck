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

test("scheduler reports opted-in database holds and manual review instead of false success",async()=>{
 const {readFileSync}=await import("node:fs");
 const src=readFileSync(new URL("./run-account-export-worker.mjs",import.meta.url),"utf8")
   .replace(/^import .*;\s*$/gm,"");
 const run=Object.getPrototypeOf(async function(){}).constructor(
   "createClient","exportWorkerOrigin","validExportInventoryResult","process","console",src
 );
 const ref="a".repeat(20), uri="https://"+ref+".supabase.co";
 const jwt=(claims)=>"e30."+Buffer.from(JSON.stringify(claims)).toString("base64url")+".dGVzdA";
 const correct=jwt({ref,role:"service_role"});
 const simulate=async ({enabled=true,mediaEnabled=true,base="idle",media="idle",key=correct,origin=uri}={})=>{
   const calls=[],logs=[];
   const process={env:{ACCOUNT_EXPORT_WORKER_ENABLED:String(enabled),ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED:String(mediaEnabled),
     NEXT_PUBLIC_SUPABASE_URL:origin,ACCOUNT_EXPORT_EXPECTED_PROJECT_REF:ref,SUPABASE_SERVICE_ROLE_KEY:key}};
   let initialized=false;
   const createClient=(endpoint,credential,options)=>{
     initialized=true;
     assert.equal(endpoint,uri);
     assert.equal(credential,correct);
     assert.throws(()=>options.global.fetch("https://wrong.example/rest"),/Unexpected worker origin/);
     return {rpc(name){
       calls.push(name);
       return {abortSignal(signal){
         assert.ok(signal instanceof AbortSignal);
         return {error:null,data:name==="run_account_export_worker"?base:{status:media,discovered_count:0}};
       }};
     }};
   };
   const console={log:value=>logs.push(value),error:value=>logs.push(value)};
   await run(createClient,exportWorkerOrigin,validExportInventoryResult,process,console);
   return {exit:process.exitCode??0,calls,logs,initialized};
 };
 const disabled=await simulate({enabled:false});
 assert.deepEqual(disabled,{exit:0,calls:[],logs:["account_export_worker: disabled"],initialized:false});
 for(const [config,diagnostic] of [
   [{key:""},"missing_service_role_key"],
   [{key:"malformed"},"service_key_format"],
   [{key:jwt({ref,role:"anon"})},"service_key_role"],
   [{key:jwt({ref:"b".repeat(20),role:"service_role"})},"service_key_project"],
   [{origin:"https://wrong.example"},"project_url"],
 ]){
   assert.deepEqual(await simulate(config),{exit:1,calls:[],initialized:false,
     logs:["account_export_worker: unavailable; diagnostic="+diagnostic]});
 }
 const held=await simulate({base:"disabled"});
 assert.equal(held.exit,1);
 assert.deepEqual(held.calls,["run_account_export_worker"]);
 assert.equal((await simulate({media:"disabled"})).exit,1);
 const review=await simulate({base:"ready",media:"review_required"});
 assert.deepEqual(review,{exit:2,calls:["run_account_export_worker","prepare_next_account_export_media"],
   logs:["account_export_worker: ready","account_export_media_worker: review_required"],initialized:true});
 assert.equal((await simulate({base:"retry",media:"review_required"})).exit,1);
 assert.equal((await simulate()).exit,0);
 assert.equal((await simulate({mediaEnabled:false,media:"disabled"})).exit,0);
});
