// Deliberately uses built-in fetch so closure also runs after npm ci fails.
import {protectedContext,origin} from "./context.mjs";
try{
 const c=protectedContext();
 const response=await fetch(origin+"/rest/v1/rpc/hc_private_media_qual_control",{
  method:"POST",redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000),
  headers:{"Content-Type":"application/json",apikey:c.serviceKey,Authorization:"Bearer "+c.serviceKey},
  body:JSON.stringify({p_action:"close",p_run:c.runId,p_fence:c.fence,p_revision:c.revision,
   p_github_run:c.githubRun,p_bucket:null,p_path:null,p_id:null,p_version:null})
 });
 if(!response.ok)throw Error();
 const result=await response.json();
 if(result?.closed!==true)throw Error();
 if(result.retired!==true){
  process.stderr.write("Grant closed. Synthetic fence retained for protected recovery.\n");
  process.exitCode=1;
 }else process.stdout.write("Grant closed and synthetic fence retired.\n");
}catch{
 process.stderr.write("Grant closure unverified. Keep Test held for protected recovery.\n");
 process.exitCode=1;
}
