const repo='jacoriejay-afk/Hoopcheck', ref='refs/heads/ops/hoopreels-mux-smoke-20261215';
const workflow=repo+'/.github/workflows/reviewed-reel-isolated-worker.yml@'+ref;
const audience='urn:hoopcheck:build32:mux-acceptance';
const muxTestEnvironment='imgi34';
// Proposed read-only route. If absent/untrusted, the dry run fails before reading Mux.
let checkpoint='runner';
const refuse=()=>new Error('Isolated ops dry run held');
const sha=/^[a-f0-9]{40}$/;
function runner(env){
 if(env.GITHUB_ACTIONS!=='true'||env.RUNNER_ENVIRONMENT!=='github-hosted'||
   env.GITHUB_EVENT_NAME!=='workflow_dispatch'||env.GITHUB_REPOSITORY_ID!=='1398296057'||
   env.GITHUB_REPOSITORY_OWNER_ID!=='336123767'||env.GITHUB_REPOSITORY!==repo||
   env.GITHUB_REF!==ref||env.GITHUB_WORKFLOW_REF!==workflow||
   env.GITHUB_WORKFLOW_SHA!==env.GITHUB_SHA||!sha.test(env.GITHUB_SHA??'')||
   env.GITHUB_RUN_ATTEMPT!=='1'||!/^[1-9][0-9]{0,19}$/.test(env.GITHUB_RUN_ID??''))throw refuse();
}
async function json(response,cap){
 if(response.status!==200||!response.body)throw refuse();
 const length=response.headers.get('content-length');
 if(length!==null&&(!/^\d{1,8}$/.test(length)||Number(length)>cap))throw refuse();
 const rd=response.body.getReader(), dec=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
 try{
  for(;;){const {done,value}=await rd.read();if(done)break;
   n+=value.byteLength;if(n>cap)throw refuse();s+=dec.decode(value,{stream:true});
  }
  const raw=JSON.parse(s+dec.decode());
  if(!raw||typeof raw!=='object'||Array.isArray(raw))throw refuse();
  return raw;
 }finally{void rd.cancel().catch(()=>{});}
}
const once=(request,url,headers)=>request(url,{
 method:'GET',headers:{accept:'application/json',...headers},redirect:'error',
 cache:'no-store',signal:AbortSignal.timeout(10000)
});
const credential=(s,max=255)=>typeof s==='string'&&s.length>7&&s.length<=max&&/^[A-Za-z0-9_.-]+$/.test(s);
const muxApiCredential=s=>typeof s==='string'&&/^[A-Za-z0-9_.+\/=-]{8,512}$/.test(s);
const base='https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/';
async function oidc(){
 runner(process.env);
 const env=process.env;
  const u=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.searchParams.has('audience')||
    !/^(?:[a-z0-9-]+\.)+actions\.githubusercontent\.com$/.test(u.hostname)||
    !credential(env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,10000))throw refuse();
  u.searchParams.set('audience',audience);
  const token=(await json(await once(fetch,u.href,{authorization:'Bearer '+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}),12000)).value;
  if(typeof token!=='string'||token.length>9800||!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token))throw refuse();

 return token
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
let phase="boot";
async function invoke(op,data={},endpoint="reel-storage-oidc-preflight"){
 const response=await fetch(base+endpoint,{method:"POST",headers:{authorization:"Bearer "+await oidc(),"content-type":"application/json"},body:JSON.stringify(endpoint==="reel-mux-launch-permit"?data:{op,data}),redirect:"error",signal:AbortSignal.timeout(35000)});
 if(!response.ok)console.error('guard status',response.status);const out=await json(response,32768);
 if(endpoint==="reel-mux-launch-permit"){if(out.state!=="launch_committed")throw refuse();return true}
 if(!out.ok){if(/^[a-z_]{1,40}$/.test(out.stage))console.error("isolated guard",out.stage);throw refuse()}
 return out.value
}
try{
 phase='fixture_auth';
 if(await invoke('setup')!==true)throw refuse();
 console.log('Two isolated Auth subjects established; waiting for guarded configuration.');
 phase='configuration';
 for(let n=0;n<20;n++){
  await wait(14000);
  if(await invoke('ready')===true){phase='storage';if(await invoke('stage')!==true)throw refuse();console.log('Private staged clip, signed owner, outsider denial, exact bytes and consent verified.');process.exit(0)}
 }
 throw refuse()
}catch{console.error('Held at',phase);process.exitCode=1}
