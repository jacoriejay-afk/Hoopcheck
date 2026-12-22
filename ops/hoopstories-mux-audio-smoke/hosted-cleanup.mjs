// No provider credentials or IDs in this runner. OIDC only, one request.
const e=process.env,repo='jacoriejay-afk/Hoopcheck',ref='refs/heads/ops/hoopstories-mux-audio-test-20261222';
const reject=()=>Error('Story cleanup held');
const brokerUrl='https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/story-mux-audio-native-cleanup-once',audience='urn:hoopcheck:build32:story-mux-audio-cleanup-once';
function assertRunner(){
 if(e.GITHUB_ACTIONS!=='true'||e.RUNNER_ENVIRONMENT!=='github-hosted'||e.GITHUB_EVENT_NAME!=='workflow_dispatch'||e.GITHUB_REPOSITORY!==repo||e.GITHUB_REPOSITORY_ID!=='1398296057'||e.GITHUB_REPOSITORY_OWNER_ID!=='336123767'||e.GITHUB_ACTOR_ID!=='336123767'||e.GITHUB_REF!==ref||e.GITHUB_WORKFLOW_REF!==repo+'/.github/workflows/story-mux-audio-cleanup-once.yml@'+ref||! /^[a-f0-9]{40}$/.test(e.GITHUB_SHA??'')||e.GITHUB_WORKFLOW_SHA!==e.GITHUB_SHA||e.GITHUB_RUN_ATTEMPT!=='1')throw reject();
}
async function read(r,url,cap,type){
 if(r.status!==200||r.url!==url||r.redirected||!r.body||(r.headers.get('content-type')??'').split(';')[0]!==type){void r.body?.cancel().catch(()=>{});throw reject();}
 const rd=r.body.getReader();let n=0,parts=[];
 try{for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>cap)throw reject();parts.push(Buffer.from(value));}return Buffer.concat(parts,n);}
 finally{void rd.cancel().catch(()=>{});rd.releaseLock();}
}
const opt={redirect:'error',cache:'no-store',signal:undefined};
async function token(){
 assertRunner();const u=new URL(e.ACTIONS_ID_TOKEN_REQUEST_URL),bearer=e.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
 if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.searchParams.has('audience')||! /^(?:[a-z0-9-]+\.)+actions\.githubusercontent\.com$/.test(u.hostname)||! /^[A-Za-z0-9_.-]{8,10000}$/.test(bearer??''))throw reject();
 u.searchParams.set('audience',audience);
 const r=await read(await fetch(u.href,{...opt,signal:AbortSignal.timeout(12000),method:'GET',headers:{Authorization:'Bearer '+bearer,Accept:'application/json'}}),u.href,12000,'application/json');
 const j=JSON.parse(r.toString('utf8'));if(typeof j.value!=='string'||j.value.length>10000||! /^[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+\.[-A-Za-z0-9_]+$/.test(j.value))throw reject();return j.value;
}
async function main(){
 assertRunner();
 const jwt=await token();
 const bytes=await read(await fetch(brokerUrl,{...opt,signal:AbortSignal.timeout(120000),method:'POST',headers:{Authorization:'Bearer '+jwt,Accept:'application/json'}}),brokerUrl,4096,'application/json');
 const r=JSON.parse(bytes.toString('utf8'));
 if(!['asset_absence_observed','upload_cancel_observed'].includes(r.state)||r.independent_absence!==true||r.privacy_complete!==false)throw reject();
 console.log('Independent exact Story provider cleanup observed; Robots retention remains held.');
}
main().catch(()=>{console.error('Story cleanup held; no replay. Reconcile exact witness and provider history.');process.exitCode=1;});
