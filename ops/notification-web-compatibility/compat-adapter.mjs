// Protected source review: exact Test Auth/one-use RPC transport. No provider,
// ordinary/production fallback, secret logging, arbitrary SQL or client grants.
import { randomBytes,createHmac,createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
const PROJECT='oibsppyngtbfaitlxlvl',ORIGIN='https://'+PROJECT+'.supabase.co';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const check=x=>{if(!x)throw Error('exact isolated notification adapter held');};
const decode=t=>{check(typeof t==='string'&&/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(t));const parts=t.split('.');return {header:JSON.parse(Buffer.from(parts[0],'base64url').toString('utf8')),payload:JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8'))};};
const legacyClaims=t=>{const {header,payload}=decode(t);check(header.alg==='HS256');return payload;};
// Current exact Test public JWKS: EC P-256/ES256, one signing kid. Rotation
// deliberately holds until independently reviewed; no arbitrary algorithm fallback.
const ACTOR_KID_SHA256='38f1ada8e87e812f420ae8de56c91f03b7aa05bd235f79713dc683ac988b6473';
const actorClaims=t=>{const {header,payload}=decode(t);check(header.alg==='ES256'&&typeof header.kid==='string'&&UUID.test(header.kid)&&createHash('sha256').update(header.kid).digest('hex')===ACTOR_KID_SHA256);return payload;};
export function isolatedKeys(env,now=Date.now){
 const service=env.PUSH_ISOLATED_SERVICE_ROLE_KEY_V2,anon=env.PUSH_NOTIFICATION_ISOLATED_ANON_KEY;
 for(const [value,role] of [[service,'service_role'],[anon,'anon']]){const c=legacyClaims(value);check(c.ref===PROJECT&&c.role===role&&Number.isFinite(c.exp)&&c.exp*1000>now());}
 check(service!==anon);
 return {service,anon};
}
export function totpCode(secret,time=Date.now()){
 check(typeof secret==='string'&&/^[A-Z2-7]{16,128}=*$/.test(secret.toUpperCase()));
 let bits=0,acc=0,out=[];const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
 for(const c of secret.toUpperCase().replace(/=+$/,'')){acc=(acc<<5)|alphabet.indexOf(c);bits+=5;if(bits>=8){bits-=8;out.push((acc>>bits)&255);}}
 const input=Buffer.alloc(8);input.writeBigUInt64BE(BigInt(Math.floor(time/30000)));
 const digest=createHmac('sha1',Buffer.from(out)).update(input).digest();const offset=digest.at(-1)&15;
 return String((digest.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
const password=()=>randomBytes(32).toString('base64url')+'!Aa9';
const same=(a,b)=>a===b;
function safeSession(t,owner,now){const c=actorClaims(t);check(c.role==='authenticated'&&c.iss===ORIGIN+'/auth/v1'&&c.sub===owner&&UUID.test(c.session_id??'')&&c.aal==='aal2'&&c.exp*1000>now()&&c.is_anonymous!==true);return c.session_id;}
function scopedFetch(key,kind,raw,approvedUsers,now){
 const factor=new RegExp('^/auth/v1/factors/'+UUID.source.slice(1,-1)+'/(challenge|verify)$');
 return async(input,init={})=>{
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url);
  const method=(init.method??input?.method??'GET').toUpperCase(),headers=new Headers(init.headers??input?.headers);
  check(url.origin===ORIGIN&&!url.username&&!url.password&&!url.hash&&headers.get('apikey')===key);
  const auth=headers.get('authorization')??'';
  if(kind==='service'||kind==='recovery-service'){
   check(auth==='Bearer '+key);
   const adminUser=url.pathname.match(/^\/auth\/v1\/admin\/users\/([0-9a-f-]{36})$/);
   check(((url.pathname==='/rest/v1/rpc/notification_dm2_web_compat_once'||(kind==='recovery-service'&&url.pathname==='/rest/v1/rpc/notification_dm2_web_compat_recovery_authorize'))&&method==='POST'&&!url.search)||(kind==='service'&&url.pathname==='/auth/v1/admin/users'&&method==='POST'&&!url.search)||(adminUser&&approvedUsers.has(adminUser[1])&&method==='PUT'&&!url.search));
  }else{
   const p=url.pathname;
   check((p==='/auth/v1/token'&&method==='POST'&&url.search==='?grant_type=password'&&auth==='Bearer '+key)||
    (p==='/auth/v1/user'&&method==='GET'&&!url.search&&auth.startsWith('Bearer '))||
    (kind==='actor'&&p==='/auth/v1/factors'&&method==='POST'&&!url.search&&auth.startsWith('Bearer '))||
    (kind==='actor'&&factor.test(p)&&method==='POST'&&!url.search&&auth.startsWith('Bearer '))||
    (p==='/auth/v1/logout'&&method==='POST'&&url.search==='?scope=global'&&auth.startsWith('Bearer ')));
   if(auth!=='Bearer '+key){const c=actorClaims(auth.slice(7));check(c.iss===ORIGIN+'/auth/v1'&&c.role==='authenticated'&&approvedUsers.has(c.sub)&&UUID.test(c.session_id??'')&&['aal1','aal2'].includes(c.aal)&&c.is_anonymous!==true&&c.exp*1000>now());}
  }
  const response=await raw(input,{...init,redirect:'error',cache:'no-store',signal:AbortSignal.timeout(15000)});
  check(!response.redirected&&(!response.url||new URL(response.url).origin===ORIGIN));return response;
 };
}
export function createWebCompatibilityAdapter({env,createClient,fetchImpl=fetch,now=Date.now}){
 check(env.HC_NOTIFICATION_WEB_COMPAT_ONLY==='true'&&env.HC_NOTIFICATION_QUALIFICATION_ENABLED==='true'&&env.GITHUB_REPOSITORY==='jacoriejay-afk/Hoopcheck'&&env.GITHUB_REPOSITORY_ID==='1398296057'&&env.GITHUB_ACTOR_ID==='336123767'&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_REF==='refs/heads/main'&&env.GITHUB_RUN_ATTEMPT==='1'&&env.HC_NOTIFICATION_PROJECT_REF===PROJECT&&env.HC_NOTIFICATION_ENVIRONMENT==='hoopcheck-push-isolated'&&env.HC_NOTIFICATION_ENVIRONMENT_ID==='30840442097'&&!env.HC_NOTIFICATION_PRODUCTION_FALLBACK&&!env.HC_NOTIFICATION_RECOVERY_ONLY&&UUID.test(env.HC_NOTIFICATION_PERMIT??'')&&!['bd6fdac8-81dd-4055-925b-dfe9acc20568','5e1e6751-10fd-4a75-aad2-2301e322be85'].includes(env.HC_NOTIFICATION_PERMIT)&&/^[1-9][0-9]{0,14}$/.test(env.GITHUB_RUN_ID??'')&&!['52234814218','52238010582','52241359460'].includes(env.GITHUB_RUN_ID)&&/^[0-9a-f]{40}$/.test(env.GITHUB_SHA??'')&&!['956dfb5825fdbb1648165c65b9bf008ec38fd58f','b23816139e4942a0f812c38f35378bcd089c433d','b3cc1a517bb5edc596381429f78528fabebf2554'].includes(env.GITHUB_SHA));
 const {service,anon}=isolatedKeys(env,now);check(typeof createClient==='function');
 const known=new Set(),clients=new Map();
 const make=(key,kind)=>createClient(ORIGIN,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:scopedFetch(key,kind,fetchImpl,known,now)}});
 const admin=make(service,'service');
 const rpc=async(i,action,args={})=>{
  check(i.permit===env.HC_NOTIFICATION_PERMIT&&i.run===env.GITHUB_RUN_ID&&i.revision===env.GITHUB_SHA&&i.expiresAt===env.HC_NOTIFICATION_EXPIRES_AT);
  const {data,error}=await admin.rpc('notification_dm2_web_compat_once',{p_permit:i.permit,p_run:Number(i.run),p_revision:i.revision,p_action:action,p_args:args});
  check(!error&&data&&data.project===PROJECT&&data.permit===i.permit&&data.run===i.run&&data.revision===i.revision);return data;
 };
 return {
  reserve:async i=>{
   // GitHub environment settings and sole required reviewer are independently
   // verified before dispatch; only its protected step has this exact key.
   // The DB burns the exact run/revision/permit and proves producer fence.
   check(env.HC_NOTIFICATION_ENVIRONMENT==='hoopcheck-push-isolated'&&env.HC_NOTIFICATION_ENVIRONMENT_ID==='30840442097');
   const result=await rpc(i,'reserve',{expiresAt:i.expiresAt});return {...result,reviewVerified:true};
  },
  provision:async i=>{
   const actors=[];
   for(const slot of ['A','B','C']){
    const email='hc-notification-'+i.permit+'-'+slot.toLowerCase()+'@example.invalid',pw=password();
    const created=await admin.auth.admin.createUser({email,password:pw,email_confirm:true,app_metadata:{hc_notification_fixture_permit:i.permit,hc_notification_fixture_slot:slot}});
    const owner=created.data?.user?.id;check(!created.error&&UUID.test(owner??'')&&created.data.user.email===email);known.add(owner);
    const client=make(anon,'actor');clients.set(owner,client);
    const signed=await client.auth.signInWithPassword({email,password:pw});check(!signed.error&&signed.data.user?.id===owner&&signed.data.session?.access_token);
    const enroll=await client.auth.mfa.enroll({factorType:'totp',friendlyName:'HoopCheck synthetic fixture'});const factor=enroll.data?.id,secret=enroll.data?.totp?.secret;check(!enroll.error&&UUID.test(factor??'')&&typeof secret==='string');
    const challenge=await client.auth.mfa.challenge({factorId:factor});check(!challenge.error&&UUID.test(challenge.data?.id??''));
    // Verify once away from TOTP rollover; never replay an ambiguous verify.
    const remainder=now()%30000;if(remainder>25000)await delay(31000-remainder);
    const verified=await client.auth.mfa.verify({factorId:factor,challengeId:challenge.data.id,code:totpCode(secret,now())});check(!verified.error);
    const sessionResult=await client.auth.getSession();const accessToken=sessionResult.data?.session?.access_token;check(!sessionResult.error&&typeof accessToken==='string');
    const session=safeSession(accessToken,owner,now),user=await client.auth.getUser(accessToken);check(!user.error&&user.data.user?.id===owner);
    const bound=await rpc(i,'actor',{slot,owner,session});check(bound.state==='actor_bound'&&bound.slot===slot);actors.push({slot,owner,session,accessToken});
   }
   const p=await rpc(i,'provisioned');check(p.state==='provisioned');return {...p,actors};
  },
  bindConversation:async(i,x)=>rpc(i,'bind',x),
  arm:async(i,x)=>{
   // Existing runner composes the exact scope manifest. The DB receives only
   // digest+fixed permit and builds its own allowlisted policy from ledger IDs.
   return rpc(i,'arm',{scopeSha256:x.scopeSha256});
  },
  physical:async(i,x)=>rpc(i,'physical',x),
  browserProof:async(i,x)=>rpc(i,'browser',x),
  cleanup:async(i)=>{
   // First disarm independently so later source/role errors cannot leave a
   // global producer on. Restore permissions in a second atomic operation.
   const disarmed=await rpc(i,'disarm');check(disarmed.state==='cleaning');
   const restored=await rpc(i,'restore');check(restored.state==='restored');
   // Private, exact marker+email resolution covers ambiguous user-create.
   const resolved=await rpc(i,'resolve');check(resolved.state==='resolved'&&Array.isArray(resolved.actors)&&resolved.actors.length<=3);
   for(const actor of resolved.actors){check(UUID.test(actor.owner)&&['A','B','C'].includes(actor.slot));known.add(actor.owner);const client=clients.get(actor.owner);
    if(client){const sess=await client.auth.getSession();check(!sess.error);if(sess.data.session){const out=await client.auth.signOut({scope:'global'});check(!out.error);}}
    const b=await admin.auth.admin.updateUserById(actor.owner,{password:password(),ban_duration:'8760h'});check(!b.error&&b.data.user?.id===actor.owner);
   }
   const cleaned=await rpc(i,'clean');check(cleaned.state==='cleaned');
   // Unknown sign-in outcome must not be assumed revoked. DB require all
   // exact fixture users banned and sessions absent before sealing.
   return rpc(i,'seal');
  },
 };
}


// Conditional recovery of the new web-only qualifier; never old permits,
// never creates a user, MFA factor, DM source or notification. New actual
// protected recovery run/expiry must claim the exact separately prepared row.
export async function recoverWebCompatibilityFailure({env,createClient,fetchImpl=fetch,now=Date.now}){
 check(env.HC_NOTIFICATION_WEB_COMPAT_RECOVERY_ONLY==='true'&&!env.HC_NOTIFICATION_WEB_COMPAT_ONLY&&!env.HC_NOTIFICATION_QUALIFICATION_ENABLED&&!env.HC_NOTIFICATION_PRODUCTION_FALLBACK&&env.GITHUB_REPOSITORY==='jacoriejay-afk/Hoopcheck'&&env.GITHUB_REPOSITORY_ID==='1398296057'&&env.GITHUB_ACTOR_ID==='336123767'&&env.GITHUB_EVENT_NAME==='workflow_dispatch'&&env.GITHUB_REF==='refs/heads/main'&&env.GITHUB_RUN_ATTEMPT==='1'&&/^[0-9a-f]{40}$/.test(env.GITHUB_SHA??'')&&/^[1-9][0-9]{0,14}$/.test(env.GITHUB_RUN_ID??'')&&env.HC_NOTIFICATION_PROJECT_REF===PROJECT&&env.HC_NOTIFICATION_ENVIRONMENT==='hoopcheck-push-isolated'&&env.HC_NOTIFICATION_ENVIRONMENT_ID==='30840442097');
 const expiresAt=env.HC_NOTIFICATION_RECOVERY_EXPIRES_AT;check(typeof expiresAt==='string'&&new Date(expiresAt).toISOString()===expiresAt&&Date.parse(expiresAt)>now()&&Date.parse(expiresAt)-now()<=900000);
 const {service,anon}=isolatedKeys(env,now),known=new Set();
 const make=(key,kind)=>createClient(ORIGIN,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false},global:{fetch:scopedFetch(key,kind,fetchImpl,known,now)}});
 const admin=make(service,'recovery-service');
 const authz=await admin.rpc('notification_dm2_web_compat_recovery_authorize',{p_run:Number(env.GITHUB_RUN_ID),p_revision:env.GITHUB_SHA,p_expires:expiresAt});const a=authz.data;
 check(!authz.error&&a?.project===PROJECT&&a.run===env.GITHUB_RUN_ID&&a.revision===env.GITHUB_SHA&&a.expiresAt===expiresAt&&UUID.test(a.subjectPermit??'')&&/^[1-9][0-9]{0,14}$/.test(a.subjectRun??'')&&/^[0-9a-f]{40}$/.test(a.subjectRevision??'')&&!['bd6fdac8-81dd-4055-925b-dfe9acc20568','5e1e6751-10fd-4a75-aad2-2301e322be85'].includes(a.subjectPermit)&&!['52234814218','52238010582','52241359460',a.run].includes(a.subjectRun)&&!['956dfb5825fdbb1648165c65b9bf008ec38fd58f','b23816139e4942a0f812c38f35378bcd089c433d','b3cc1a517bb5edc596381429f78528fabebf2554'].includes(a.subjectRevision)&&/^[0-9a-f]{32}$/.test(a.subjectFingerprint??'')&&/^[0-9a-f]{64}$/.test(a.terminalReceiptSha256??'')&&Array.isArray(a.owners)&&a.owners.length<=3);
 if(a.state==='unstarted_failure_held_clean'){check(a.owners.length===0);return {state:'unstarted_web_compatibility_failure_held_clean'};}
 check(a.state==='cleanup_authorized_disarmed'&&new Set(a.owners.map(x=>x.owner)).size===a.owners.length&&new Set(a.owners.map(x=>x.slot)).size===a.owners.length);
 const rpc=async(action,state)=>{const {data,error}=await admin.rpc('notification_dm2_web_compat_once',{p_permit:a.subjectPermit,p_run:Number(a.subjectRun),p_revision:a.subjectRevision,p_action:action,p_args:{}});check(!error&&data?.project===PROJECT&&data.permit===a.subjectPermit&&data.run===a.subjectRun&&data.revision===a.subjectRevision&&data.state===state);return data;};
 // Authorizer atomically claimed/disarmed; even a lost claim response cannot
 // leave producer on. Restore in its own transaction, never replay reserve.
 await rpc('restore','restored');const resolved=await rpc('resolve','resolved');
 check(Array.isArray(resolved.actors)&&resolved.actors.length===a.owners.length&&a.owners.every(x=>['A','B','C'].includes(x.slot)&&UUID.test(x.owner)&&Number.isSafeInteger(x.sessionCount)&&x.sessionCount>=0&&Number.isSafeInteger(x.refreshCount)&&x.refreshCount>=0&&typeof x.banned==='boolean'&&resolved.actors.some(y=>y.slot===x.slot&&y.owner===x.owner)));
 for(const x of a.owners){
  const owner=x.owner,email='hc-notification-'+a.subjectPermit+'-'+x.slot.toLowerCase()+'@example.invalid';known.add(owner);
  const exactUser=u=>u?.id===owner&&u.email===email&&u.app_metadata?.hc_notification_fixture_permit===a.subjectPermit&&u.app_metadata?.hc_notification_fixture_slot===x.slot;
  if(x.sessionCount>0||x.refreshCount>0){
   // Do not unban a held actor with residual sessions; separate recovery review.
   check(!x.banned&&Date.parse(expiresAt)>now());const pw=password();const reset=await admin.auth.admin.updateUserById(owner,{password:pw});check(!reset.error&&exactUser(reset.data?.user));
   check(Date.parse(expiresAt)>now());const client=make(anon,'recovery-actor');const login=await client.auth.signInWithPassword({email,password:pw});check(!login.error&&exactUser(login.data?.user));
   const token=login.data?.session?.access_token,c=actorClaims(token);check(c.iss===ORIGIN+'/auth/v1'&&c.role==='authenticated'&&c.sub===owner&&c.aal==='aal1'&&UUID.test(c.session_id??'')&&c.is_anonymous!==true&&c.exp*1000>now());
   const real=await client.auth.getUser(token);check(!real.error&&exactUser(real.data?.user));const out=await client.auth.signOut({scope:'global'});check(!out.error);
  }
  const banned=await admin.auth.admin.updateUserById(owner,{password:password(),ban_duration:'8760h'});check(!banned.error&&exactUser(banned.data?.user));
 }
 await rpc('clean','cleaned');const sealed=await rpc('seal','sealed');check(sealed.physicalProofComplete===false&&sealed.allGatesDark===true&&sealed.originalPoliciesAndAclRestored===true&&sealed.exactSourcesAndNoticesAbsent===true&&sealed.syntheticSessionsRevoked===true&&sealed.temporaryPrivilegesAbsent===true&&sealed.noActiveLeases===true);
 return {state:'failed_web_compatibility_cleanup_sealed'};
}
