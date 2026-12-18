// Scheduler entry point. No hosted registration and no default configuration.
// Run only from an approved private worker environment; never in a browser.
// Mirrors scripts/run-account-export-worker.mjs.
import {createProductionDeletionTick} from "../lib/server/account-deletion-production-adapter.ts";
import {productionDeletionScope} from "../lib/server/account-deletion-production-scope.ts";
// Match the explicitly provisioned legacy service-role JWT to the isolated or
// production project before constructing a client. Supabase still verifies it.
function serviceKeyDiagnostic(key,expectedRef){
 if(!key)return "missing_service_role_key";
 if(typeof key!=="string"||key.length>8192)return "service_key_format";
 let claims;
 try{
  const parts=key.split(".");
  if(parts.length!==3||!parts.every(p=>/^[A-Za-z0-9_-]+$/.test(p)))return "service_key_format";
  claims=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));
 }catch{return "service_key_format";}
 if(claims?.role!=="service_role")return "service_key_role";
 if(claims?.ref!==expectedRef)return "service_key_project";
 return null;
}
const allowed=new Set(["disabled","idle","completed","retry","busy","aborted","error","limit"]);
// Never treat a typo in a check command as permission to consume the queue.
const args=process.argv?.slice(2)??[];
if(args.length>0){
 let status="config_checked_network_not_run";
 if(args.length!==1||args[0]!=="--check-config")status="unsupported_arguments";
 else if(process.env.ACCOUNT_DELETION_WORKER_ENABLED!=="true")status="worker_not_armed";
 else {
  const ref=process.env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF;
  const url="https://"+ref+".supabase.co";
  const bound=/^[a-z0-9]{20}$/.test(ref??"")&&
   (process.env.NEXT_PUBLIC_SUPABASE_URL===url||process.env.NEXT_PUBLIC_SUPABASE_URL===url+"/");
  const version=process.env.ACCOUNT_DELETION_APPROVED_POLICY_VERSION;
  status=!bound ? "project_url"
   : serviceKeyDiagnostic(process.env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY,ref)
   ?? (!productionDeletionScope ? "reviewed_scope_missing"
    : !version||version!==productionDeletionScope.policyVersion ? "policy_binding_mismatch" : status);
 }
 if(status==="config_checked_network_not_run")console.log("account_deletion_worker_preflight: "+status);
 else { console.error("account_deletion_worker_preflight: "+status); process.exitCode=2; }
}else if(process.env.ACCOUNT_DELETION_WORKER_ENABLED!=="true"){
 console.log("account_deletion_worker: disabled");
}else{
 try{
  const ref=process.env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF;
  const url="https://"+ref+".supabase.co";
  const bound=/^[a-z0-9]{20}$/.test(ref??"")&&
   (process.env.NEXT_PUBLIC_SUPABASE_URL===url||process.env.NEXT_PUBLIC_SUPABASE_URL===url+"/");
  const diagnostic=bound ? serviceKeyDiagnostic(process.env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY,ref) : "project_url";
  if(diagnostic){
   console.error("account_deletion_worker: unavailable; diagnostic="+diagnostic);
   process.exitCode=1;
  }else{
   const tick=createProductionDeletionTick(productionDeletionScope);
   const r=await tick(AbortSignal.timeout(300000));
   if(!r||!allowed.has(r.status)||!Number.isSafeInteger(r.completed)||r.completed<0)throw Error("worker failed");
   console.log("account_deletion_worker: "+r.status);
   // An opted-in worker that cannot run is not healthy: with every switch on
   // but no registered reviewed scope or no approved policy binding, the
   // adapter fails closed and this run must surface that, not pass silently.
   if(r.status==="disabled"||r.status==="error"||r.status==="retry")process.exitCode=1;
  }
 }catch{
  console.error("account_deletion_worker: unavailable");
  process.exitCode=1;
 }
}
