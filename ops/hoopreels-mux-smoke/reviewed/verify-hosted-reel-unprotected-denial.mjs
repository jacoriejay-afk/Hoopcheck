// Focused hosted check. This job has NO protected environment, provider
// credentials, fixture identity or database access. A genuine GitHub OIDC
// token without the protected environment must fail closed in both relays.
const reject=()=>Error("Unexpected protected relay scope result");
const repo="jacoriejay-afk/Hoopcheck",ref="refs/heads/ops/hoopreels-mux-smoke-20261215";
const e=process.env;
if(e.GITHUB_ACTIONS!=="true"||e.RUNNER_ENVIRONMENT!=="github-hosted"||e.GITHUB_EVENT_NAME!=="workflow_dispatch"||
 e.GITHUB_REPOSITORY!==repo||e.GITHUB_REPOSITORY_ID!=="1398296057"||e.GITHUB_REPOSITORY_OWNER_ID!=="336123767"||
 e.GITHUB_REF!==ref||e.GITHUB_WORKFLOW_REF!==repo+"/.github/workflows/reviewed-reel-isolated-worker.yml@"+ref||
 !/^[a-f0-9]{40}$/.test(e.GITHUB_SHA??"")||e.GITHUB_WORKFLOW_SHA!==e.GITHUB_SHA||e.GITHUB_RUN_ATTEMPT!=="1")throw reject();
const u=new URL(e.ACTIONS_ID_TOKEN_REQUEST_URL);
const token=e.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
if(u.protocol!=="https:"||u.port||u.username||u.password||u.hash||u.searchParams.has("audience")||
 !/^(?:[a-z0-9-]+\.)+actions\.githubusercontent\.com$/.test(u.hostname)||!/^[A-Za-z0-9_.-]{8,10000}$/.test(token??""))throw reject();
u.searchParams.set("audience","urn:hoopcheck:build32:mux-acceptance");
const issued=await fetch(u.href,{headers:{Authorization:"Bearer "+token,Accept:"application/json"},redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
if(!issued.ok)throw reject();
const rd=issued.body.getReader(), utf=new TextDecoder("utf-8",{fatal:true});let decoded="",count=0;
try{
 for(;;){const {done,value}=await rd.read();if(done)break;count+=value.length;if(count>12000)throw reject();decoded+=utf.decode(value,{stream:true});}
}finally{await rd.cancel().catch(()=>{});rd.releaseLock();}
const jwt=JSON.parse(decoded+utf.decode()).value;
if(typeof jwt!=="string"||jwt.length>9800||!/^[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+$/.test(jwt))throw reject();
const reel="00000000-0000-4000-8000-000000000001",fence="00000000-0000-4000-8000-000000000002";
const origin="https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/";
const probes=[
 ["reel-mux-protected-run-state",{operation:"prepare",reel}],
 ["reel-mux-protected-fixture-read",{operation:"read_verified_fixture",reel,fence}]
];
for(const [route,args] of probes){
 const r=await fetch(origin+route,{method:"POST",headers:{Authorization:"Bearer "+jwt,"Content-Type":"application/json"},
  body:JSON.stringify(args),redirect:"error",cache:"no-store",signal:AbortSignal.timeout(10000)});
 const len=r.headers.get("content-length");
 if(r.status!==403||r.redirected||!r.body||(len!==null&&Number(len)>128))throw reject();
 const p=r.body.getReader();let n=0,s="";
 try{
  for(;;){const {done,value}=await p.read();if(done)break;n+=value.length;if(n>128)throw reject();s+=new TextDecoder().decode(value);}
 }finally{await p.cancel().catch(()=>{});p.releaseLock();}
 const d=JSON.parse(s);
 if(!d||Object.keys(d).length!==1||d.state!=="held")throw reject();
}
console.log("Hosted OIDC without protected environment denied by both isolated Test relays. No permit or provider requests.");
