// Review-only ops dry run. No code path constructs a Mux write or calls a permit endpoint.
import {createPrivateKey, createPublicKey, sign, verify} from 'node:crypto';
import {pathToFileURL} from 'node:url';
const repo='jacoriejay-afk/Hoopcheck', ref='refs/heads/ops/hoopreels-mux-smoke-20261215';
const workflow=repo+'/.github/workflows/reviewed-reel-isolated-worker.yml@'+ref;
const audience='urn:hoopcheck:build32:mux-acceptance';
const muxTestEnvironment='imgi34';
// Proposed read-only route. If absent/untrusted, the dry run fails before reading Mux.
const dry='https://oibsppyngtbfaitlxlvl.supabase.co/functions/v1/reel-mux-launch-preflight';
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
export async function rehearsal(mode,{env=process.env,request=fetch}={}){
 runner(env);
 if(mode==='oidc'){
  const u=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL);
  if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash||u.searchParams.has('audience')||
    !/^(?:[a-z0-9-]+\.)+actions\.githubusercontent\.com$/.test(u.hostname)||
    !credential(env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,10000))throw refuse();
  u.searchParams.set('audience',audience);
  const token=(await json(await once(request,u.href,{authorization:'Bearer '+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN}),12000)).value;
  if(typeof token!=='string'||token.length>9800||!/^[\w-]+\.[\w-]+\.[\w-]+$/.test(token))throw refuse();
  const reply=await json(await once(request,dry,{authorization:'Bearer '+token}),128);
  if(reply.state!=='protected_environment_review_verified'||Object.keys(reply).length!==1)throw refuse();
  return 'Protected environment and signed OIDC verified; no permit requested.';
 }
 if(mode==='mux-identity'){
  checkpoint='configuration';
  const id=env.MUX_TOKEN_ID,key=env.MUX_TOKEN_SECRET;
  const kid=env.MUX_SIGNING_KEY_ID, pem=env.MUX_SIGNING_PRIVATE_KEY;
  if(!muxApiCredential(id)||!muxApiCredential(key)||!credential(kid)||
    typeof pem!=='string'||pem.length>20000||pem.length<128)throw refuse();
  checkpoint='local signer validation';
  const privateKey=createPrivateKey(pem.includes('-----BEGIN')?pem.replaceAll('\\n','\n'):Buffer.from(pem,'base64'));
  if(privateKey.asymmetricKeyType!=='rsa'||(privateKey.asymmetricKeyDetails?.modulusLength??0)<2048)throw refuse();
  const challenge=Buffer.from('hoopcheck.local-signing-preflight');
  if(!verify('RSA-SHA256',challenge,createPublicKey(privateKey),sign('RSA-SHA256',challenge,privateKey)))throw refuse();
  const headers={authorization:'Basic '+Buffer.from(id+':'+key).toString('base64')};
  checkpoint='Mux identity GET';
  const me=(await json(await once(request,'https://api.mux.com/system/v1/whoami',headers),6000)).data;
  checkpoint='Mux Test environment match';
  if(me?.organization_name!=='HoopCheck'||me.environment_name!=='HoopCheck Test'||
    me.environment_type!=='development'||me.environment_id!==muxTestEnvironment)throw refuse();
  checkpoint='signer GET';
  const response=await once(request,'https://api.mux.com/system/v1/signing-keys/'+encodeURIComponent(kid),headers);
  if(response.status===403)checkpoint='signer read permission denied';
  if(response.status===404)checkpoint='signer missing in Test';
  const signer=(await json(response,3000)).data;
  checkpoint='signer identity match';
  if(signer?.id!==kid)throw refuse();
  return 'Existing Mux Test identity, signing-key ID and local RSA signing verified with GET only.';
 }
 throw refuse();
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 try { console.log(await rehearsal(process.argv[2])); }
 catch { console.error('Isolated ops dry run held at '+checkpoint+'. No launch permit or Mux write attempted.'); process.exitCode=1; }
}
