const repository="jacoriejay-afk/Hoopcheck",ref="refs/heads/ops/hoopreels-mux-smoke-20261215";
const endpoint="https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/reel-mux-launch-permit";
const workflow=repository+"/.github/workflows/reviewed-reel-isolated-worker.yml@"+ref;
const audience="urn:hoopcheck:build32:mux-acceptance";
const refuse=()=>Error("Protected broker held; reconcile without retry");
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
async function strictObject(r,cap){
 if(r?.status!==200||r.redirected||!r.body)throw refuse();
 const len=r.headers.get("content-length");
 if(len!==null&&(!/^\d{1,8}$/.test(len)||Number(len)>cap))throw refuse();
 const rd=r.body.getReader(),decode=new TextDecoder("utf-8",{fatal:true});let n=0,s="";
 try{
  for(;;){const {value,done}=await rd.read();if(done)break;n+=value.byteLength;if(n>cap)throw refuse();s+=decode.decode(value,{stream:true});}
  const v=JSON.parse(s+decode.decode());
  if(!v||typeof v!=="object"||Array.isArray(v))throw refuse();
  return v;
 }finally{await rd.cancel().catch(()=>{});rd.releaseLock();}
}
/** Only instantiate in the reviewed budgeted Test job. The exact broker
 * verifies JWT issuer, signature, expiry, live environment approval, and
 * durable one-use database pin. This client never retries. */
export function protectedMuxBrokerClient({env,run,workflowSha,reel,fence,assertCurrent,request=fetch}={}){
 if(!env||!/^[1-9][0-9]{0,19}$/.test(run??"")||!/^[a-f0-9]{40}$/.test(workflowSha??"")||
  !uuid.test(reel??"")||!uuid.test(fence??"")||typeof assertCurrent!=="function"||typeof request!=="function")throw refuse();
 const eligible=()=>assertCurrent()===true&&env.GITHUB_ACTIONS==="true"&&env.RUNNER_ENVIRONMENT==="github-hosted"&&
  env.GITHUB_EVENT_NAME==="workflow_dispatch"&&env.GITHUB_REPOSITORY_ID==="1398296057"&&env.GITHUB_REPOSITORY_OWNER_ID==="336123767"&&
  env.GITHUB_REPOSITORY===repository&&env.GITHUB_REF===ref&&env.GITHUB_WORKFLOW_REF===workflow&&
  env.GITHUB_WORKFLOW_SHA===workflowSha&&env.GITHUB_SHA===workflowSha&&env.GITHUB_RUN_ATTEMPT==="1"&&env.GITHUB_RUN_ID===run;
 let attempted=false;
 return async args=>{
  if(attempted||!eligible()||!args||Object.keys(args).length!==3||args.operation!=="claim_launch"||args.reel!==reel||args.fence!==fence)throw refuse();
  attempted=true;
  try{
   const u=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL),bearer=env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
   if(u.protocol!=="https:"||u.port||u.username||u.password||u.hash||u.searchParams.has("audience")||
     !/^(?:[a-z0-9-]+\.)+actions\.githubusercontent\.com$/.test(u.hostname)||
     !/^[A-Za-z0-9_.-]{8,10000}$/.test(bearer??""))throw refuse();
   u.searchParams.set("audience",audience);
   const {value:jwt}=await strictObject(await request(u.href,{method:"GET",headers:{Accept:"application/json",Authorization:"Bearer "+bearer},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)}),12000);
   if(!eligible()||typeof jwt!=="string"||jwt.length>9800||!/^[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+$/.test(jwt))throw refuse();
   const v=await strictObject(await request(endpoint,{method:"POST",headers:{Authorization:"Bearer "+jwt,"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({operation:"claim_launch",reel,fence}),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(25000)}),1024);
   if(!eligible()||Object.keys(v).length!==1||v.state!=="launch_committed")throw refuse();
   return "launch_committed";
  }catch{throw refuse();}
 };
}
