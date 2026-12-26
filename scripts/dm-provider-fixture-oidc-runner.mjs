// Review only. No tokens or credentials stored as GitHub secrets or files.
// Same process signs in real disposable users, enrolls/verifies AAL2, then invokes
// exact provider harness using the in-memory access tokens.
import {randomBytes,createHash,createHmac} from 'node:crypto';
import {setTimeout as wait} from 'node:timers/promises';
import {createClient} from '@supabase/supabase-js';
const ORIGIN='https://oibsppyngtbfaitlxlvl.supabase.co';
const REPO='jacoriejay-afk/Hoopcheck',ENDPOINT=ORIGIN+'/functions/v1/hc-dm-provider-fixture-oidc-once';
const UUID=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const SHA=/^[0-9a-f]{40}$/,RUN=/^[1-9][0-9]{0,19}$/;
const must=v=>{if(!v)throw Error('fixture-held')};
const safe=r=>{must(r&&!r.error&&r.data!==null&&r.data!==undefined);return r.data};
const env=process.env;
const permit=env.PROVIDER_PROOF_PERMIT_ID,run=env.GITHUB_RUN_ID,revision=env.GITHUB_SHA;
const proof=randomBytes(32).toString('hex'),digest=createHash('sha256').update(proof,'utf8').digest('hex');
const actors=new Map(),slots=['uploader','peer'];let claimed=false,started=false,completed=false,closed=false,pk;
const email=slot=>'dm-provider-'+permit+'-'+slot+'@example.invalid';
function totp(secret){
 must(typeof secret==='string'&&/^[A-Z2-7]{16,128}={0,8}$/.test(secret));let bits=0,v=0;const out=[];
 for(const c of secret.replace(/=+$/,'')){v=(v<<5)|'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'.indexOf(c);bits+=5;if(bits>=8){bits-=8;out.push((v>>>bits)&255)}}
 const key=Buffer.from(out),counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)));
 try{const mac=createHmac('sha1',key).update(counter).digest(),i=mac.at(-1)&15;return String((mac.readUInt32BE(i)&0x7fffffff)%1000000).padStart(6,'0')}finally{key.fill(0);counter.fill(0);out.fill(0)}
}
function fetchBound(input,init={},ms=15000){return fetch(input,{...init,redirect:'error',cache:'no-store',signal:AbortSignal.any([...(init.signal?[init.signal]:[]),AbortSignal.timeout(ms)])})}
async function token(){
 const u=new URL(env.ACTIONS_ID_TOKEN_REQUEST_URL??'');must(u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&!u.hash&&(u.hostname==='token.actions.githubusercontent.com'||u.hostname.endsWith('.actions.githubusercontent.com'))&&env.ACTIONS_ID_TOKEN_REQUEST_TOKEN);
 u.searchParams.set('audience',ENDPOINT);
 const r=await fetchBound(u,{headers:{Authorization:'Bearer '+env.ACTIONS_ID_TOKEN_REQUEST_TOKEN,Accept:'application/json'}});
 must(r.ok&&!r.redirected);const j=await r.json();must(typeof j.value==='string'&&j.value.length<=10000&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(j.value));return j.value;
}
async function edge(action,extra={}){
 const r=await fetchBound(ENDPOINT,{method:'POST',headers:{Authorization:'Bearer '+await token(),'Content-Type':'application/json'},body:JSON.stringify({permit,run,revision,proof,action,...extra})},45000);
 must(r.ok&&!r.redirected&&r.url===ENDPOINT);const j=await r.json();
 if(j.receipt){must(j.receipt.permit_id===permit&&j.receipt.run_id===run&&j.receipt.revision===revision&&j.receipt.deadline>Date.now())}
 return j;
}
function signedFetch(input,init={}){
 const u=new URL(typeof input==='string'?input:input.url??input);
 must(u.origin===ORIGIN&&!u.username&&!u.password&&!u.hash&&(
 /^\/auth\/v1\/(token|user|factors(?:\/[0-9a-f-]{36}\/(?:challenge|verify))?)$/.test(u.pathname)||
 /^\/rest\/v1\/rpc\/(confirm_active_account_session|get_current_user_admin_role)$/.test(u.pathname)));
 return fetchBound(input,init);
}
async function createActor(slot){
 const password=randomBytes(32).toString('base64url')+'Aa1!';
 const r=await edge('create',{slot,password});must(r.receipt.phase===slot+'_bound'&&UUID.test(r.user_id));
 const client=createClient(ORIGIN,pk,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:signedFetch}});
 const first=safe(await client.auth.signInWithPassword({email:email(slot),password})).session;must(first?.user.id===r.user_id);
 const actor={id:r.user_id,client,token:first.access_token};actors.set(slot,actor);
 const f=safe(await client.auth.mfa.enroll({factorType:'totp',friendlyName:'Disposable provider QA'}));must(UUID.test(f.id)&&f.totp?.secret);
 const challenge=safe(await client.auth.mfa.challenge({factorId:f.id}));must(UUID.test(challenge.id));
 // Never retry a failed MFA verification or reuse an actor.
 safe(await client.auth.mfa.verify({factorId:f.id,challengeId:challenge.id,code:totp(f.totp.secret)}));
 const session=safe(await client.auth.getSession()).session;must(session?.user.id===actor.id);actor.token=session.access_token;
 const actual=safe(await client.auth.getUser(actor.token)).user;
 const claims=JSON.parse(Buffer.from(actor.token.split('.')[1],'base64url'));
 const assurance=safe(await client.auth.mfa.getAuthenticatorAssuranceLevel());
 must(actual.id===actor.id&&actual.email===email(slot)&&actual.email_confirmed_at&&actual.role==='authenticated'&&actual.is_anonymous===false&&actual.app_metadata?.dm_provider_fixture_permit===permit&&actual.app_metadata?.dm_provider_fixture_slot===slot&&claims.iss===ORIGIN+'/auth/v1'&&claims.aud==='authenticated'&&claims.sub===actor.id&&claims.role==='authenticated'&&claims.aal==='aal2'&&claims.is_anonymous===false&&UUID.test(claims.session_id)&&assurance.currentLevel==='aal2');
 const a=await client.rpc('confirm_active_account_session'),b=await client.rpc('get_current_user_admin_role');
 must(!a.error&&a.data===true&&!b.error&&b.data===null);
}
try{
 must(env.GITHUB_ACTIONS==='true'&&env.GITHUB_REPOSITORY===REPO&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_REF==='refs/heads/main'&&env.GITHUB_ACTOR==='jacoriejay-afk'&&env.GITHUB_TRIGGERING_ACTOR==='jacoriejay-afk'&&env.GITHUB_RUN_ATTEMPT==='1'&&env.GITHUB_WORKFLOW_REF===REPO+'/.github/workflows/dm-provider-fixture-signed-test.yml@refs/heads/main'&&UUID.test(permit??'')&&RUN.test(run??'')&&SHA.test(revision??'')&&env.PROVIDER_PROOF_REVIEWED_REVISION===revision);
 const cfg=await edge('config');must(['upload','recovery'].includes(cfg.mode));
 if(cfg.mode==='upload'){pk=cfg.publishable;must(/^sb_publishable_[A-Za-z0-9_-]{20,256}$/.test(pk));}
 else must(Object.keys(cfg).length===1&&!('publishable' in cfg));
 console.log('DM_PROVIDER_PIN_REQUIRED',JSON.stringify({permit,run,revision,digest}));await wait(120000);
 if(cfg.mode==='recovery'){
  const executed=await edge('recover_held_version');const r=executed.result;
  const keys=['status','recovery_id','original_permit','run_id','revision','id','version','digest','catalog_absent'];
  must(r?.status==='recovered-held-synthetic'&&r.recovery_id===permit&&r.original_permit==='24f85076-fa78-4682-b58a-decf86beff2b'&&r.run_id===run&&r.revision===revision&&r.id==='107a8c42-8608-4657-b0e2-b4bf9f50ba86'&&r.version==='f3f6df3c-2fd9-418e-aca5-96f79f326f45'&&r.digest==='2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20'&&r.catalog_absent===true&&Object.keys(r).length===keys.length&&keys.every(k=>Object.hasOwn(r,k)));
  console.log(JSON.stringify(Object.fromEntries(keys.map(k=>[k,r[k]]))));completed=true;closed=true;
 }else{
 started=true;const claim=await edge('claim');must(claim.receipt.phase==='claimed');claimed=true;
 await createActor('uploader');await createActor('peer');
 const owner=actors.get('uploader'),peer=actors.get('peer');
 const active=await edge('activate',{owner_token:owner.token,peer_token:peer.token});must(active.receipt.phase==='active');
 const executed=await edge('execute_write_once',{owner_token:owner.token,peer_token:peer.token});
 const result=executed.result;must(result?.status==='passed-write-once-synthetic'&&result.permit_id===permit&&result.run_id===run&&result.revision===revision&&result.digest==='2e9b06dc65a4dec84a3eb3124553ec93ca27c78221e64ab2177d0f1412cfcb20'&&UUID.test(result.id??'')&&/^[A-Za-z0-9._:-]{1,256}$/.test(result.version??''));
 const receiptKeys=['status','permit_id','run_id','revision','digest','id','version'];
 must(Object.keys(result).length===receiptKeys.length&&receiptKeys.every(k=>Object.hasOwn(result,k)));
 // Never log an unfiltered Edge payload or an opaque allocation path.
 console.log(JSON.stringify(Object.fromEntries(receiptKeys.map(k=>[k,result[k]]))));completed=true;
 }
}catch{console.error('Synthetic provider fixture held; no automatic retries.');process.exitCode=1}
finally{
 if(started){
  try{const stop=await edge('stop');must(stop.receipt.phase==='stopped');
   for(const slot of slots){const actor=actors.get(slot);if(actor){const result=await edge('revoke',{slot,token:actor.token});must(result.revoked===true)}}
   if(completed&&actors.size===2){const r=await edge('close');must(r.receipt.phase==='closed');closed=true}
  }catch{console.error('Synthetic session retirement held; independent operator reconciliation required.');process.exitCode=1}
 }
 actors.clear();if(!closed)process.exitCode=1;
}
