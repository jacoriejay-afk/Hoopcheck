const e=process.env,repo='jacoriejay-afk/Hoopcheck',ref='refs/heads/ops/hoopstories-mux-smoke-20261221';
const reject=()=>Error('Story protected preflight held');
if(e.GITHUB_ACTIONS!=='true'||e.RUNNER_ENVIRONMENT!=='github-hosted'||e.GITHUB_EVENT_NAME!=='workflow_dispatch'||e.GITHUB_REPOSITORY!==repo||e.GITHUB_REPOSITORY_ID!=='1398296057'||e.GITHUB_REPOSITORY_OWNER_ID!=='336123767'||e.GITHUB_ACTOR_ID!=='336123767'||e.GITHUB_REF!==ref||e.GITHUB_WORKFLOW_REF!==repo+'/.github/workflows/story-mux-protected-preflight.yml@'+ref||! /^[a-f0-9]{40}$/.test(e.GITHUB_SHA??'')||e.GITHUB_WORKFLOW_SHA!==e.GITHUB_SHA||e.GITHUB_RUN_ATTEMPT!=='1')throw reject();
const u=new URL(e.ACTIONS_ID_TOKEN_REQUEST_URL),bearer=e.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.searchParams.has('audience')||! /^(?:[a-z0-9-]+\.)+actions\.githubusercontent\.com$/.test(u.hostname)||! /^[A-Za-z0-9_.-]{8,10000}$/.test(bearer??''))throw reject();
u.searchParams.set('audience','urn:hoopcheck:build32:story-mux-native-no-spend');
async function read(r,url,cap){
 if(r.status!==200||r.url!==url||r.redirected||!r.body||! /^application\/json\b/i.test(r.headers.get('content-type')??''))throw reject();
 const rd=r.body.getReader(),d=new TextDecoder('utf-8',{fatal:true});let n=0,s='';
 try{for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>cap)throw reject();s+=d.decode(value,{stream:true});}return JSON.parse(s+d.decode());}
 finally{await rd.cancel().catch(()=>{});rd.releaseLock();}
}
const opt={redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)};
const token=await read(await fetch(u.href,{...opt,method:'GET',headers:{Authorization:'Bearer '+bearer,Accept:'application/json'}}),u.href,12000);
if(typeof token?.value!=='string'||token.value.length>10000||! /^[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+$/.test(token.value))throw reject();
const url='https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/story-mux-native-no-spend';
const p=await read(await fetch(url,{...opt,method:'POST',headers:{Authorization:'Bearer '+token.value,Accept:'application/json'}}),url,512);
if(Object.keys(p).length!==1||p.state!=='protected_story_test_held_verified_no_spend')throw reject();
console.log('Protected isolated Story held capability verified; no fixture or provider operations.');
