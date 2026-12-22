import {readFileSync} from 'node:fs';
import {randomBytes,createHash} from 'node:crypto';
const project='oibsppyngtbfaitlxlvl',origin='https://'+project+'.supabase.co',fixture='b4832c4d-b67b-4f69-b242-d21052adb74e';
const repo='jacoriejay-afk/Hoopcheck',ref='refs/heads/ops/hoopreels-mux-smoke-20261215',workflow=repo+'/.github/workflows/reviewed-reel-isolated-worker.yml@'+ref;
const UUID=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/,SHA=/^[a-f0-9]{40}$/,RUN=/^[1-9][0-9]{0,19}$/,JWT=/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;
const retiredIds=new Set(['efd4133f-bf5f-4d86-9ab5-f3e8b503831e','baf7eb20-660e-4cdb-8c3c-552af3e9ec62','54acd730-37b6-4cc8-8843-3a6c78204ef6','78b451d1-7414-4b8a-959f-65db19f1bb52']);
const retiredRuns=new Set(['50767546674','50769235169','50770362496']);
const lanes=Object.freeze([Object.freeze({lane:'owner',alias:'912e1a11-22ff-4ec7-bc7b-51fe2209e5a4',name:'Pro Hooper',first:'Pro',last:'Hooper'}),Object.freeze({lane:'outsider',alias:'c21c1688-7ccb-41d3-a718-d5457b78896d',name:'Club Insider',first:'Club',last:'Insider'})]);
const probe='3bedf26d-1d0f-436d-8bae-f48a1e5231d0',admin=origin+'/auth/v1/admin/users',settings=origin+'/auth/v1/settings';
const E=process.env,run=E.GITHUB_RUN_ID,head=E.GITHUB_SHA,held=()=>Error('Held; exact alias reconciliation required; no replay');
const uid=v=>typeof v==='string'&&UUID.test(v)&&!retiredIds.has(v)&&v!==probe&&!lanes.some(a=>a.alias===v);
function gate(){
 const inputs=JSON.parse(readFileSync(E.GITHUB_EVENT_PATH,'utf8')).inputs;
 if(E.GITHUB_ACTIONS!=='true'||E.RUNNER_ENVIRONMENT!=='github-hosted'||E.GITHUB_EVENT_NAME!=='workflow_dispatch'||E.GITHUB_REPOSITORY!==repo||E.GITHUB_REPOSITORY_ID!=='1398296057'||E.GITHUB_REPOSITORY_OWNER_ID!=='336123767'||E.GITHUB_ACTOR_ID!=='336123767'||E.GITHUB_REF!==ref||E.GITHUB_REF_PROTECTED!=='true'||E.GITHUB_WORKFLOW_REF!==workflow||E.GITHUB_WORKFLOW_SHA!==head||!SHA.test(head??'')||!RUN.test(run??'')||retiredRuns.has(run)||E.GITHUB_RUN_ATTEMPT!=='1'||inputs?.mode!=='protected-fresh-qa-identities'||inputs?.fresh_qa_confirmation!=='CREATE ONLY TWO FRESH REEL QA IDENTITIES'||(inputs?.fence??'')!=='')throw held();
}
function keys(){
 const legacy=E.REEL_FRESH_TEST_LEGACY_SERVICE_JWT,secret=E.REEL_FRESH_TEST_AUTH_SECRET,pub=E.REEL_FRESH_TEST_PUBLISHABLE;
 if(!JWT.test(legacy??'')||legacy.length>4096||!/^sb_secret_[A-Za-z0-9_-]{20,256}$/.test(secret??'')||!/^sb_publishable_[A-Za-z0-9_-]{20,256}$/.test(pub??''))throw held();
 const j=JSON.parse(Buffer.from(legacy.split('.')[1],'base64url').toString('utf8'));
 if(j.ref!==project||j.role!=='service_role'||!Number.isSafeInteger(j.exp)||j.exp<=Math.floor(Date.now()/1000))throw held();
 return Object.freeze({legacy,secret,pub});
}
async function readJson(response,url,cap=20000){
 if(response.redirected||response.url!==url||!response.body||!/^application\/json\b/i.test(response.headers.get('content-type')??''))throw held();
 const rd=response.body.getReader(),chunks=[];let n=0;
 try{for(;;){const x=await rd.read();if(x.done)break;n+=x.value.byteLength;if(n>cap)throw held();chunks.push(x.value)}return JSON.parse(Buffer.concat(chunks).toString('utf8'))}
 finally{await rd.cancel().catch(()=>{});rd.releaseLock()}
}
async function request(url,key,{method='GET',bearer,body}={}){
 // All destinations determined by fixed existing source or exact created IDs; key always in apikey.
 if(![admin,settings,admin+'/'+probe].includes(url)&&!(url.startsWith(admin+'/')&&uid(url.slice(admin.length+1))))throw held();
 if(method!=='GET'&&!(method==='POST'&&url===admin&&body))throw held();
 const r=await fetch(url,{method,headers:{apikey:key,Accept:'application/json',...(bearer?{Authorization:'Bearer '+bearer}:{}),...(body?{'Content-Type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(11000)});
 if(r.redirected||r.url!==url)throw held();
 return r;
}
async function credentialScopes(k){
 // Exact non-existent ID; no enumeration. Official GoTrue user_not_found means gateway accepted the key.
 for(const [key,bearer] of [[k.legacy,k.legacy],[k.secret,undefined]]){
  const r=await request(admin+'/'+probe,key,{bearer});
  if(r.status!==404)throw held();
  const v=await readJson(r,admin+'/'+probe);
  if(v.error_code!=='user_not_found'&&v.code!=='user_not_found'&&r.headers.get('x-sb-error-code')!=='user_not_found'&&r.headers.get('sb-error-code')!=='user_not_found')throw held();
 }
 const bad=await request(settings,'sb_publishable_INVALID_NON_SECRET_REEL_TEST_ONLY');
 if(![401,403].includes(bad.status))throw held();if(bad.body)await bad.body.cancel();
 const positive=await request(settings,k.pub);if(positive.status!==200)throw held();const config=await readJson(positive,settings);
 if(!config||typeof config!=='object'||Array.isArray(config)||typeof config.disable_signup!=='boolean'||!config.external||typeof config.external!=='object')throw held();
 const denied=await request(admin+'/'+probe,k.pub);if(![401,403].includes(denied.status))throw held();if(denied.body)await denied.body.cancel();
 return Object.freeze({legacyServiceKeySha256:hash(k.legacy),authSecretSha256:hash(k.secret),publishableKeySha256:hash(k.pub)});
}
const hash=v=>createHash('sha256').update(v).digest('hex');
const attempted=new Set();
function sameUser(u,a,email,started){
 return uid(u?.id)&&u.email===email&&u.app_metadata?.hc32_fixture===fixture&&u.app_metadata?.hc32_lane===a.lane&&u.app_metadata?.hc32_create_run===run&&u.app_metadata?.hc32_create_head===head&&typeof u.email_confirmed_at==='string'&&u.email_confirmed_at.length>0&&u.role==='authenticated'&&u.is_anonymous===false&&Number.isFinite(Date.parse(u.created_at))&&Date.parse(u.created_at)>=started-30000&&Date.parse(u.created_at)<=Date.now()+5000;
}
async function create(k,a){
 if(attempted.has(a.alias))throw held();attempted.add(a.alias);
 const started=Date.now(),email='hc32-'+a.alias+'@example.invalid',username='hc32_'+a.alias.replaceAll('-','').slice(0,15);
 const user_metadata={first_name:a.first,last_name:a.last,full_name:a.name,username,account_type:'player',position:'PG',years_pro:0,professional_experience:false,is_adult:true,birthdate:'1995-01-01',gender:'prefer_not_to_say',basketball_type:'mens',agreed_to_terms:true,terms_accepted_at:new Date(started).toISOString(),terms_version:'2026-10-01'};
 const app_metadata={hc32_fixture:fixture,hc32_lane:a.lane,hc32_create_run:run,hc32_create_head:head};
 const r=await request(admin,k.secret,{method:'POST',body:{email,password:randomBytes(36).toString('base64url'),email_confirm:true,user_metadata,app_metadata}});
 // Never retry a failed/ambiguous POST, including duplicate alias.
 if(![200,201].includes(r.status))throw held();
 const u=await readJson(r,admin);if(!sameUser(u,a,email,started))throw held();
 const getUrl=admin+'/'+u.id,read=await request(getUrl,k.secret);if(read.status!==200)throw held();
 const v=await readJson(read,getUrl);if(!sameUser(v,a,email,started)||v.id!==u.id)throw held();
 return {fixture,project,run,head,lane:a.lane,alias:a.alias,user:v.id,username,createdAt:v.created_at};
}
async function main(){
 gate();const k=keys(),proof=await credentialScopes(k);
 console.log(JSON.stringify({state:'verified_exact_Test_key_scope',fixture,project,run,head,...proof,providerAuthority:false}));
 const receipts=[];for(const a of lanes){const r=await create(k,a);if(receipts.some(x=>x.user===r.user))throw held();receipts.push(r);console.log(JSON.stringify({state:'exact_fresh_Test_auth_identity',...r,providerAuthority:false}));}
 console.log('two_exact_disposable_Test_identities_created_no_Storage_or_provider');
}
main().catch(()=>{console.error('Held. Reconcile only the two exact fixed aliases. No automatic retries, no paid authority.');process.exitCode=2});
