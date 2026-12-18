// Scheduler entry point. No hosted registration and no default configuration.
// Run only from an approved private worker environment; never in a browser.
import { createClient } from "@supabase/supabase-js";
import { exportWorkerOrigin, validExportInventoryResult } from "../lib/server/account-export-worker-guard.mjs";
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
const allowed=new Set(["disabled","idle","ready","retry","failed"]);
// Never treat a typo in a check command as permission to consume the queue.
const args=process.argv?.slice(2)??[];
if(args.length>0){
 let status="config_checked_network_not_run";
 if(args.length!==1||args[0]!=="--check-config")status="unsupported_arguments";
 else if(process.env.ACCOUNT_EXPORT_WORKER_ENABLED!=="true")status="worker_not_armed";
 else {
  const ref=process.env.ACCOUNT_EXPORT_EXPECTED_PROJECT_REF;
  const url=exportWorkerOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL,ref);
  status=!url ? "project_url" : serviceKeyDiagnostic(process.env.SUPABASE_SERVICE_ROLE_KEY,ref) ?? status;
 }
 if(status==="config_checked_network_not_run")console.log("account_export_worker_preflight: "+status);
 else { console.error("account_export_worker_preflight: "+status); process.exitCode=2; }
}else if(process.env.ACCOUNT_EXPORT_WORKER_ENABLED!=="true"){
 console.log("account_export_worker: disabled");
}else{
 try{
  const url=exportWorkerOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.ACCOUNT_EXPORT_EXPECTED_PROJECT_REF);
  const key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  const diagnostic=url ? serviceKeyDiagnostic(key,process.env.ACCOUNT_EXPORT_EXPECTED_PROJECT_REF) : "project_url";
  if(diagnostic){
   console.error("account_export_worker: unavailable; diagnostic="+diagnostic);
   process.exitCode=1;
  }else{
   const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},
    global:{fetch:(input,init)=>{
     if(new URL(input instanceof Request?input.url:input).origin!==url)throw Error("Unexpected worker origin");
     return fetch(input,{...init,redirect:"error",cache:"no-store"});
    }}});
   if(process.env.ACCOUNT_EXPORT_WORKER_ENABLED!=="true")throw Error("worker disabled");
   const r=await client.rpc("run_account_export_worker").abortSignal(AbortSignal.timeout(90000));
   if(process.env.ACCOUNT_EXPORT_WORKER_ENABLED!=="true"||r.error||!allowed.has(r.data))throw Error("worker failed");
   console.log("account_export_worker: "+r.data);
   // An opted-in worker against a disabled SQL policy is not healthy.
   // The SQL tick may still have swept expired records before reporting disabled.
   if(r.data==="failed"||r.data==="retry"||r.data==="disabled")process.exitCode=1;
   if(process.env.ACCOUNT_EXPORT_WORKER_ENABLED==="true"&&process.env.ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED==="true"&&r.data!=="disabled"){
    const media=await client.rpc("prepare_next_account_export_media").abortSignal(AbortSignal.timeout(90000));
    if(process.env.ACCOUNT_EXPORT_WORKER_ENABLED!=="true"||process.env.ACCOUNT_EXPORT_MEDIA_WORKER_ENABLED!=="true"||media.error||!validExportInventoryResult(media.data))throw Error("media inventory unavailable");
    console.log("account_export_media_worker: "+media.data.status);
    if(media.data.status==="disabled")process.exitCode=1;
    // The held inventory needs human review, not another attempt.
    if(media.data.status==="review_required"&&!process.exitCode)process.exitCode=2;
   }
  }
 }catch{
  console.error("account_export_worker: unavailable");
  process.exitCode=1;
 }
}
