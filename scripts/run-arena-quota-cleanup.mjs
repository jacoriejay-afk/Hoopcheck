// Review-only scheduler entry point; do not register or run against hosted data
// until quota retention and operating environment are separately approved.
import { createClient } from "@supabase/supabase-js";
const count=(n,limit)=>typeof n==="number"&&Number.isSafeInteger(n)&&n>=0&&n<=limit;
if(process.env.ARENA_QUOTA_CLEANUP_ENABLED!=="true"){
 console.log("arena_quota_cleanup: disabled");
}else{
 try{
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
  if(!url||!key||new URL(url).protocol!=="https:")throw Error("configuration");
  const batch=100;
  const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  const r=await client.rpc("run_arena_quota_cleanup",{p_limit:batch}).abortSignal(AbortSignal.timeout(90000));
  const d=r.data;
  if(r.error||!d||!["disabled","complete"].includes(d.status)||!count(d.self_removed,batch)||!count(d.personal_removed,batch)||!count(d.skipped,batch*2)||(d.status==="disabled"&&(d.self_removed||d.personal_removed||d.skipped)))throw Error("cleanup unavailable");
  console.log("arena_quota_cleanup: "+JSON.stringify({status:d.status,self_removed:d.self_removed,personal_removed:d.personal_removed,skipped:d.skipped}));
 }catch{
  console.error("arena_quota_cleanup: unavailable");
  process.exitCode=1;
 }
}
