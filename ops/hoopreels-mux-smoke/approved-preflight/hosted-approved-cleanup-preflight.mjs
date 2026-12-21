import {readFileSync} from "node:fs";
const e=process.env,repo="jacoriejay-afk/Hoopcheck",ref="refs/heads/ops/hoopreels-mux-smoke-20261215";
const wf=repo+"/.github/workflows/reviewed-reel-isolated-worker.yml@"+ref;
const reject=()=>Error("Approved Test cleanup preflight unavailable");
if(e.GITHUB_ACTIONS!=="true"||e.RUNNER_ENVIRONMENT!=="github-hosted"||
 e.GITHUB_EVENT_NAME!=="workflow_dispatch"||e.GITHUB_REPOSITORY!==repo||e.GITHUB_REPOSITORY_ID!=="1398296057"||
 e.GITHUB_REPOSITORY_OWNER_ID!=="336123767"||e.GITHUB_ACTOR_ID!=="336123767"||e.GITHUB_REF!==ref||e.GITHUB_WORKFLOW_REF!==wf||
 !/^[a-f0-9]{40}$/.test(e.GITHUB_SHA??"")||e.GITHUB_SHA!==e.GITHUB_WORKFLOW_SHA||e.GITHUB_RUN_ATTEMPT!=="1"||
 JSON.parse(readFileSync(e.GITHUB_EVENT_PATH,"utf8")).inputs?.mode!=="protected-authorization")throw reject();
const u=new URL(e.ACTIONS_ID_TOKEN_REQUEST_URL),bearer=e.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
if(u.protocol!=="https:"||u.port||u.username||u.password||u.hash||u.searchParams.has("audience")||
 !/^(?:[a-z0-9-]+\.)+actions\.githubusercontent\.com$/.test(u.hostname)||!/^[A-Za-z0-9_.-]{8,10000}$/.test(bearer??""))throw reject();
u.searchParams.set("audience","urn:hoopcheck:build32:mux-cleanup");
async function limited(r,url,cap){
 if(r.status!==200||r.url!==url||r.redirected||!r.body||!/^application\/json\b/i.test(r.headers.get("content-type")??""))throw reject();
 const rd=r.body.getReader(),d=new TextDecoder("utf-8",{fatal:true});let n=0,s="";
 try{for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>cap)throw reject();s+=d.decode(value,{stream:true});}return JSON.parse(s+d.decode());}
 finally{await rd.cancel().catch(()=>{});rd.releaseLock();}
}
const options={redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)};
const token=await limited(await fetch(u.href,{...options,method:"GET",headers:{Authorization:"Bearer "+bearer,Accept:"application/json"}}),u.href,12000);
if(typeof token?.value!=="string"||token.value.length>10000||!/^[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+$/.test(token.value))throw reject();
const url="https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/reel-mux-close-preflight";
const proof=await limited(await fetch(url,{...options,method:"POST",headers:{Authorization:"Bearer "+token.value,Accept:"application/json"}}),url,512);
if(Object.keys(proof).length!==1||proof.state!=="protected_cleanup_authorization_verified_no_spend")throw reject();
console.log("Approved protected runner reached the native Test cleanup authorization check. Staged fixture intact, no permit, no provider or Storage writes.");
