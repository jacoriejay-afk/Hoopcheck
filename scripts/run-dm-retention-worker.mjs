// Private scheduler only. Default off; never provision a schedule or key here.
if(process.env.DM_RETENTION_WORKER_ENABLED!=="true"){
 console.log("dm_retention_worker: disabled");
}else{
 try{
  const ref=process.env.ACCOUNT_DELETION_EXPECTED_PROJECT_REF;
  const key=process.env.ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY;
  if(!/^[a-z0-9]{20}$/.test(ref??"")||typeof key!=="string"||key.length>8192)throw Error("binding");
  const url="https://"+ref+".supabase.co";
  if(![url,url+"/"].includes(process.env.NEXT_PUBLIC_SUPABASE_URL))throw Error("binding");
  const parts=key.split(".");
  if(parts.length!==3||!parts.every(part=>/^[A-Za-z0-9_-]+$/.test(part)))throw Error("binding");
  const claims=JSON.parse(Buffer.from(parts[1],"base64url").toString("utf8"));
  if(claims.role!=="service_role"||claims.ref!==ref)throw Error("binding");
  const result=await fetch(url+"/rest/v1/rpc/run_dm_retention_worker",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+key,"Content-Type":"application/json"},body:"{}",signal:AbortSignal.timeout(30000),redirect:"error"});
  if(!result.ok)throw Error("rpc");
  const count=await result.json();
  if(!Number.isSafeInteger(count)||count<0||count>300)throw Error("receipt");
  console.log("dm_retention_worker: completed");
 }catch{
  // No keys, report IDs, evidence, or provider error payloads in logs.
  console.error("dm_retention_worker: unavailable");process.exitCode=1;
 }
}
