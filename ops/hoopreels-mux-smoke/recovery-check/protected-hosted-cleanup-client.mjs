const repo="jacoriejay-afk/Hoopcheck";
const ref="refs/heads/ops/hoopreels-mux-smoke-20261215";
const workflow=repo+"/.github/workflows/reviewed-reel-isolated-worker.yml@"+ref;
const audience="urn:hoopcheck:build32:mux-cleanup";
const route="https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/reel-mux-protected-closure";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const hash=/^[a-f0-9]{40}$/;
const fail=()=>Error("Protected Test closure held; no retry of provider mutations");
async function json(r,url,max){
 if(r?.status!==200||r.redirected||r.url!==url||!r.body||!/^application\/json\b/i.test(r.headers.get("content-type")??""))throw fail();
 const n=r.headers.get("content-length");
 if(n!==null&&(!/^\d+$/.test(n)||Number(n)>max))throw fail();
 const read=r.body.getReader(),decode=new TextDecoder("utf-8",{fatal:true});let seen=0,out="";
 try{
  for(;;){const {done,value}=await read.read();if(done)break;seen+=value.byteLength;if(seen>max)throw fail();out+=decode.decode(value,{stream:true});}
  return JSON.parse(out+decode.decode());
 }finally{await read.cancel().catch(()=>{});read.releaseLock();}
}
/** Dedicated independently reviewed cleanup runner only. This exposes no
 * Mux upload or paid broker operation, and sends no Storage version paths. */
export function createProtectedHostedCleanupClient({env,reel,fence,request=fetch}={}){
 if(!env||!uuid.test(reel??"")||!uuid.test(fence??"")||typeof request!=="function")throw fail();
 const run=env.GITHUB_RUN_ID;
 const current=()=>env.GITHUB_ACTIONS==="true"&&env.RUNNER_ENVIRONMENT==="github-hosted"&&
  env.GITHUB_EVENT_NAME==="workflow_dispatch"&&env.GITHUB_REPOSITORY===repo&&env.GITHUB_REPOSITORY_ID==="1398296057"&&
  env.GITHUB_REPOSITORY_OWNER_ID==="336123767"&&env.GITHUB_ACTOR_ID==="336123767"&&env.GITHUB_REF===ref&&
  env.GITHUB_WORKFLOW_REF===workflow&&hash.test(env.GITHUB_SHA??"")&&env.GITHUB_SHA===env.GITHUB_WORKFLOW_SHA&&
  env.GITHUB_RUN_ATTEMPT==="1"&&env.GITHUB_RUN_ID===run&&/^[1-9][0-9]{0,19}$/.test(run??"");
 if(!current())throw fail();
 const u=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL),bearer=env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
 if(u.protocol!=="https:"||u.port||u.username||u.password||u.hash||u.searchParams.has("audience")||
  !/^(?:[a-z0-9-]+\.)+actions\.githubusercontent\.com$/.test(u.hostname)||!/^[A-Za-z0-9_.-]{8,10000}$/.test(bearer??""))throw fail();
 u.searchParams.set("audience",audience);
 let claimAttempt=false,confirmAttempt=false,rawAttempt=false,lease=null;
 const safe={redirect:"error",cache:"no-store"};
 async function call(operation,extra={}){
  if(!current())throw fail();
  const t=await json(await request(u.href,{...safe,method:"GET",headers:{Accept:"application/json",Authorization:"Bearer "+bearer},
   signal:AbortSignal.timeout(9000)}),u.href,12000);
  if(!current()||typeof t?.value!=="string"||t.value.length>10000||!/^[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+$/.test(t.value))throw fail();
  const v=await json(await request(route,{...safe,method:"POST",headers:{Authorization:"Bearer "+t.value,"Content-Type":"application/json"},
   body:JSON.stringify({operation,reel,fence,...extra}),signal:AbortSignal.timeout(30000)}),route,7000);
  if(!current())throw fail();
  return v;
 }
 const known=j=>lease!==null&&j&&Object.keys(lease).length===Object.keys(j).length&&
  Object.keys(lease).every(k=>Object.is(lease[k],j[k]));
 let prepared=false;
 const db=Object.freeze({
  withdrawalFenceV1:true,
  async claim(key){
   if(claimAttempt||key!==reel)throw fail();claimAttempt=true;
   const p=await call("claim_mux");
   if(p?.state!=="claimed"||p.lease?.reel_id!==reel||p.lease?.fence!==fence||p.lease.project_binding!=="imgi34"||
     p.lease.test_asset!==true||!uuid.test(p.lease.cleanup_fence??""))throw fail();
   lease=Object.freeze({...p.lease});return lease;
  },
  async verify(j){if(!known(j))return false;const p=await call("verify_mux",{cleanupFence:lease.cleanup_fence});return p?.state==="verified";},
  async prepareDeleteOnce(j,witness){
   if(!known(j)||prepared)throw fail();prepared=true;
   const p=await call("prepare_delete",{cleanupFence:lease.cleanup_fence,witness});return p?.state==="authorized_once";
  },
  async readDeleteWitness(j){
   if(!known(j))throw fail();
   const p=await call("observe_delete",{cleanupFence:lease.cleanup_fence});
   if(p?.state!=="observed")throw fail();return p.witness;
  },
  async confirm(j,proof){
   if(!known(j)||confirmAttempt)throw fail();confirmAttempt=true;
   const p=await call("confirm_mux",{cleanupFence:lease.cleanup_fence,proof});return p?.state==="confirmed";
  }
 });
 return Object.freeze({db,async finishRaw(){if(rawAttempt)throw fail();rawAttempt=true;const p=await call("close_raw");return p?.state==="closed";}});
}
