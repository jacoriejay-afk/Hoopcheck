import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import * as crypto from 'node:crypto';
import * as dmMachineOidcHeader from '../lib/server/dm-machine-oidc-header.mjs';
import * as appleStep6Header from '../lib/server/apple-step6-machine-header.mjs';

function compile(path, imports=()=>{throw Error('unexpected import')}) {
  const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const out={exports:{}};new Function('require','exports','module',code)(imports,out.exports,out);return out.exports;
}
const core=compile('../lib/auth/apple-review-context.ts');
const proof=compile('../lib/server/apple/review-cohort-proof.ts',name=>{assert.equal(name,'node:crypto');return crypto;});
const admission=compile('../lib/server/apple/review-admission.ts',name=>name==='../../auth/apple-review-context'?core:name==='./review-cohort-proof'?proof:name==='node:crypto'?crypto:(()=>{throw Error(name)})());
const operation=compile('../lib/server/apple/review-operation.ts',name=>name==='server-only'?{}:name==='./review-admission'?admission:name==='node:crypto'?crypto:(()=>{throw Error(name)})());
const owner='11111111-1111-4111-8111-111111111111';
const other='22222222-2222-4222-8222-222222222222';
const session='33333333-3333-4333-8333-333333333333';
const now=Date.now();
const api='https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app';
const context=core.createAppleReviewContext({enabled:true,database:core.REVIEW_SUPABASE_ORIGIN,api,approvedApi:api});
const config={HOOPCHECK_APP_REVIEW_BILLING_ENABLED:'true',HOOPCHECK_APP_REVIEW_ACCOUNT_ID:owner,
  HOOPCHECK_APP_REVIEW_EXPIRES_AT:new Date(now+86400000).toISOString(),HOOPCHECK_APP_REVIEW_API_ORIGIN_MODE:"vercel-generated-deployment-v1",VERCEL_PROJECT_ID:"prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz",VERCEL_DEPLOYMENT_ID:"dpl_UnitImmutableFixture123456",VERCEL_URL:new URL(api).hostname,NEXT_PUBLIC_SUPABASE_URL:context.database,
  APPLE_IAP_ENABLED:'true',APPLE_IAP_ENVIRONMENT:'Sandbox',VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',
  HOOPCHECK_APP_REVIEW_COHORT_READY:'true',HOOPCHECK_APP_REVIEW_COHORT_GENERATION:'fixture-generation-001',HOOPCHECK_APP_REVIEW_COHORT_HMAC_KEY:Buffer.alloc(32,7).toString('base64'), HOOPCHECK_APP_REVIEW_PUBLIC_KEY_SHA256:crypto.createHash('sha256').update('sb_publishable_fixture').digest('hex'), HOOPCHECK_APP_REVIEW_SERVICE_KEY_SHA256:crypto.createHash('sha256').update('sb_secret_fixture').digest('hex')};
// Synthetic shape-only tokens prove routing constraints, never cryptographic
// authorization. In production the isolated Supabase Auth verifies exact JWTs.
const claims={iss:context.issuer,aud:'authenticated',role:'authenticated',is_anonymous:false,sub:owner,session_id:session,
  exp:Math.floor(now/1000)+3600,iat:Math.floor(now/1000)-1,aal:'aal1'};
const jwt=(override={})=>'fixture.'+Buffer.from(JSON.stringify({...claims,...override})).toString('base64url')+'.fixture';
test('review context is immutable, exact Test issuer and pinned HTTPS API; disabled/misconfigured inputs deny',()=>{
  assert.equal(context.database,core.REVIEW_SUPABASE_ORIGIN);assert.ok(Object.isFrozen(context));
  const base={enabled:true,database:context.database,api,approvedApi:api};
  for(const extra of [{enabled:false},{database:core.PRODUCTION_SUPABASE_ORIGIN},{database:'https://foreign.supabase.co'},
    {api:'https://wrong.example.com'},{api:'https://hoopcheck.online',approvedApi:'https://hoopcheck.online'},
    {api:'https://hoopcheck-nine.vercel.app',approvedApi:'https://hoopcheck-nine.vercel.app'},
    {api:context.database,approvedApi:context.database},{api:'https://review.example.com:443'},
    {api:'https://review.example.com/path'},{api:'https://review.example.com?x=1'},
    {api:'https://a@review.example.com'},{api:'http://review.example.com'},{api:'https://127.0.0.1',approvedApi:'https://127.0.0.1'}])
    assert.throws(()=>core.createAppleReviewContext({...base,...extra}),/isolated review/);
});
test('server review enrollment is default-dark and rejects incomplete config, production or expired enrollment',()=>{
  assert.equal(admission.reviewAdmission({},now),null);
  assert.equal(admission.reviewAdmission({HOOPCHECK_APP_REVIEW_BILLING_ENABLED:'false'},now),null);
  const value=admission.reviewAdmission(config,now);assert.equal(value.owner,owner);assert.ok(Object.isFrozen(value));
  for(const extra of [{HOOPCHECK_APP_REVIEW_BILLING_ENABLED:undefined},{HOOPCHECK_APP_REVIEW_BILLING_ENABLED:'false'},
    {HOOPCHECK_APP_REVIEW_ACCOUNT_ID:undefined},{HOOPCHECK_APP_REVIEW_ACCOUNT_ID:'email@example.com'},
    {HOOPCHECK_APP_REVIEW_EXPIRES_AT:new Date(now-1).toISOString()},
    {HOOPCHECK_APP_REVIEW_EXPIRES_AT:new Date(now+15*86400000).toISOString()},
    {HOOPCHECK_APP_REVIEW_EXPIRES_AT:'2026-02-30T00:00:00.000Z'},
    {HOOPCHECK_APP_REVIEW_API_ORIGIN_MODE:undefined},{HOOPCHECK_APP_REVIEW_APPROVED_API_ORIGIN:api},{VERCEL_URL:'hoopcheck-app-review-isolated-preview-hoopcheck.vercel.app'},{VERCEL_DEPLOYMENT_ID:'dpl_GpQv7GPwv4mDfTcGrzGFqikq6Fvt'},{VERCEL_PROJECT_ID:'foreign'},{VERCEL_TARGET_ENV:undefined},{APPLE_IAP_ENABLED:'false'},
    {APPLE_IAP_ENVIRONMENT:'Production'},{VERCEL_ENV:'production'},{VERCEL_TARGET_ENV:'production'},
    {NEXT_PUBLIC_SUPABASE_URL:core.PRODUCTION_SUPABASE_ORIGIN}])
    assert.throws(()=>admission.reviewAdmission({...config,...extra},now),/isolated review/);
});
test('token claims cannot cross issuer, owner, role, audience, expiry or session fence',()=>{
  const accepted=core.readReviewSession(context,jwt(),now);assert.equal(accepted.owner,owner);assert.equal(accepted.session,session);
  assert.ok(core.sameReviewSession(accepted,core.readReviewSession(context,jwt({exp:claims.exp+60}),now)));
  assert.equal(core.sameReviewSession(accepted,core.readReviewSession(context,jwt({session_id:other}),now)),false);
  for(const extra of [{iss:core.PRODUCTION_SUPABASE_ORIGIN+'/auth/v1'},{iss:context.issuer+'/'},{sub:null},
    {aud:'service_role'},{role:'service_role'},{is_anonymous:true},{is_anonymous:undefined},{client_id:null},{client_id:'oauth-fixture'},{client_id:false},
    {exp:Math.floor(now/1000)-1},{exp:'9999999999'},{iat:9999999999},{session_id:null},{aal:'aal3'}])
    assert.throws(()=>core.readReviewSession(context,jwt(extra),now),/isolated review/);
});
test('API URL builder and persistent namespace cannot silently re-point to production',()=>{
  assert.equal(core.reviewApiUrl(context,'/api/membership'),api+'/api/membership');
  assert.equal(core.reviewApiUrl(context,'/api/team?id=123'),api+'/api/team?id=123');
  for(const value of ['https://hoopcheck.online/api/membership','//hoopcheck.online/api','/api/../auth','/api/%2f%2fother','/api//other','/api/\\other','/api/one#fragment','/api/one\n','/auth/v1/user'])
    assert.throws(()=>core.reviewApiUrl(context,value),/isolated review/);
  assert.notEqual(core.reviewStorageKey(context,'auth-token'),'auth-token');
  for(const value of ['../account','token:user','a b'])assert.throws(()=>core.reviewStorageKey(context,value));
});
test('review account admission is limited to actual Apple/membership/bootstrap routes and same owner/session after verification',()=>{
  const a=admission.reviewAdmission(config,now);
  for(const path of ['/api/mobile/purchases/config','/api/mobile/purchases/intent','/api/mobile/purchases/sync','/api/membership','/api/mobile/bootstrap']){
    const anchor=admission.reviewRequestSession(a,api+path,jwt(),now);
    assert.doesNotThrow(()=>admission.confirmReviewRequest(a,anchor,owner,jwt(),now));
    assert.throws(()=>admission.confirmReviewRequest(a,anchor,other,jwt(),now));
    assert.throws(()=>admission.confirmReviewRequest(a,anchor,owner,jwt({session_id:other}),now));
    assert.throws(()=>admission.confirmReviewRequest(a,anchor,owner,jwt({exp:claims.exp+172800}),now+86400001));
  }
  for(const url of ['https://hoopcheck.online/api/membership',api+'/api/mobile/play/purchases/verify',api+'/login',api+'/api/membership?user=foreign'])
    assert.throws(()=>admission.reviewRequestSession(a,url,jwt(),now));
  assert.throws(()=>admission.reviewRequestSession(a,api+'/api/membership',jwt({sub:other}),now));
});
test('the actual receipt write boundary rejects foreign owner, production and expired review enrollment',()=>{
  assert.doesNotThrow(()=>admission.reviewWriteOwner({},other,'Production',now)); // existing production behaviour
  assert.doesNotThrow(()=>admission.reviewWriteOwner(config,owner,'Sandbox',now));
  assert.throws(()=>admission.reviewWriteOwner(config,other,'Sandbox',now));
  assert.throws(()=>admission.reviewWriteOwner(config,owner,'Production',now));
  assert.throws(()=>admission.reviewWriteOwner(config,owner,'Sandbox',now+86400001));
});
test('actual appleRequest fails before Auth on wrong issuer/owner/host and before service client on failed live verification',async()=>{
  // Exercise the actual route entry, with dependency substitutions ONLY in
  // this disconnected test. No provider call or network access is possible.
  const old=Object.fromEntries([...Object.keys(config),'VERCEL_TARGET_ENV'].map(k=>[k,process.env[k]]));
  const keys=['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY','SUPABASE_SERVICE_ROLE_KEY'];
  const keysBefore=Object.fromEntries(keys.map(k=>[k,process.env[k]]));

  Object.assign(process.env,config,{NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture'});
  try {
    let calls=[], verify=true, verifiedOwner=owner, confirmed=true, active=true, mfa=false, lease=true, leaseError=null, revokedDuringLease=false, leaseArgs=[];
    class Err extends Error { constructor(code,status,message){super(message);this.code=code;this.status=status;}}
    const service=compile('../lib/server/apple/service.ts',name=>({
      'server-only':{},'@supabase/supabase-js':{createClient:(url,key)=>{
        calls.push([url,key]);
        if(key==='sb_secret_fixture')return {service:true};
        return {auth:{getUser:async token=>({data:{user:verify?{id:verifiedOwner,email_confirmed_at:confirmed?'present':null}:null},error:null})},
          rpc:async (name,args)=>{if(name==='app_review_has_session_lease'){leaseArgs.push(args);if(revokedDuringLease)process.env.HOOPCHECK_APP_REVIEW_COHORT_GENERATION='fixture-generation-002';return{data:lease,error:leaseError};}return{data:name==='confirm_active_account_session'?active:null,error:null};}};
      }},stripe:{},'../../stripe-key-mode':{},'node:crypto':{},
      '../../auth/mfa-core':{assuranceForVerifiedUser:()=>({required:mfa})},'../../billing/apple-products':{},
      './proofs':{AppleBillingError:Err},'./review-admission':admission,'./review-operation':operation,
    })[name]??(()=>{throw Error(name);})());
    const issued=proof.issueVerifiedReviewCohort(admission.reviewCohortFor(admission.reviewAdmission(config,now),config),core.readReviewSession(context,jwt(),now),now);
    const request=(token=jwt(),url=api+'/api/mobile/purchases/config',cohort=issued)=>new Request(url,{headers:{Authorization:'Bearer '+token,...(cohort?{'x-hoopcheck-review-cohort':cohort}:{})}});
    for(const absent of [null,'wrong']){calls=[];await assert.rejects(service.appleRequest(request(jwt(),api+'/api/mobile/purchases/config',absent)),{code:'apple_review_unavailable'});assert.deepEqual(calls,[]);}
    for (const key of ['NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY','SUPABASE_SERVICE_ROLE_KEY']) {
      const original=process.env[key];try{process.env[key]='sb_secret_foreign';calls=[];await assert.rejects(service.appleRequest(request()),{code:'apple_review_unavailable'});assert.deepEqual(calls,[]);}finally{process.env[key]=original;}
    }
    for(const req of [request(jwt({iss:core.PRODUCTION_SUPABASE_ORIGIN+'/auth/v1'})),request(jwt({sub:other})),request(jwt(),'https://hoopcheck.online/api/membership')]){
      calls=[];await assert.rejects(service.appleRequest(req),{code:'apple_review_unavailable'});assert.deepEqual(calls,[]);
    }
    for(const change of [()=>{verify=false},()=>{confirmed=false},()=>{mfa=true},()=>{active=false},()=>{verifiedOwner=other}]){
      verify=true;confirmed=true;mfa=false;active=true;verifiedOwner=owner;change();calls=[];
      await assert.rejects(service.appleRequest(request(),false));
      assert.deepEqual(calls,[[context.database,'sb_publishable_fixture']]);
    }
    verify=true;confirmed=true;mfa=false;active=true;verifiedOwner=owner;calls=[];
    for(const alter of [()=>lease=false,()=>leaseError={code:"PGRST202"},()=>revokedDuringLease=true]){
      Object.assign(process.env,config);lease=true;leaseError=null;revokedDuringLease=false;calls=[];alter();
      await assert.rejects(service.appleRequest(request()),{code:'apple_review_unavailable'});
      assert.deepEqual(calls,[[context.database,'sb_publishable_fixture']]);
    }
    Object.assign(process.env,config);lease=true;leaseError=null;revokedDuringLease=false;calls=[];leaseArgs=[];
    assert.equal((await service.appleRequest(request())).user.id,owner);
    assert.deepEqual(leaseArgs,[{p_generation:config.HOOPCHECK_APP_REVIEW_COHORT_GENERATION,p_expires_at_ms:proof.verifyReviewCohort(admission.reviewCohortFor(admission.reviewAdmission(config,now),config),core.readReviewSession(context,jwt(),now),issued,now).expiresAt}]);
    assert.deepEqual(calls,[[context.database,'sb_publishable_fixture'],[context.database,'sb_secret_fixture']]);
    // Normal isolated QA and ordinary production never call the Review lease RPC.
    for(const key of Object.keys(config).filter(k=>k.startsWith("HOOPCHECK_APP_REVIEW_")))delete process.env[key];
    lease=false;leaseArgs=[];calls=[];
    assert.equal((await service.appleRequest(request(jwt(),api+'/api/mobile/purchases/config',null))).user.id,owner);
    assert.deepEqual(leaseArgs,[]);assert.deepEqual(calls,[[context.database,'sb_publishable_fixture'],[context.database,'sb_secret_fixture']]);
    process.env.NEXT_PUBLIC_SUPABASE_URL=core.PRODUCTION_SUPABASE_ORIGIN;process.env.VERCEL_ENV='production';calls=[];leaseArgs=[];
    assert.equal((await service.appleRequest(request(jwt({iss:core.PRODUCTION_SUPABASE_ORIGIN+'/auth/v1'}),'https://hoopcheck.online/api/mobile/purchases/config',null))).user.id,owner);
    assert.deepEqual(leaseArgs,[]);assert.deepEqual(calls,[[core.PRODUCTION_SUPABASE_ORIGIN,'sb_publishable_fixture'],[core.PRODUCTION_SUPABASE_ORIGIN,'sb_secret_fixture']]);
  } finally {
    for(const [k,v] of Object.entries({...old,...keysBefore}))v===undefined?delete process.env[k]:process.env[k]=v;
  }
});
test('actual synchronization refuses wrong signed owner before provider and expired enrollment before the membership RPC',async()=>{
  const old=Object.fromEntries([...Object.keys(config),'VERCEL_TARGET_ENV'].map(k=>[k,process.env[k]]));

  Object.assign(process.env,config);
  try {
    class Err extends Error { constructor(code,status,message){super(message);this.code=code;this.status=status;}}
    const service=compile('../lib/server/apple/service.ts',name=>({
      'server-only':{},'@supabase/supabase-js':{},stripe:{},'../../stripe-key-mode':{},'node:crypto':{},
      '../../auth/mfa-core':{},'../../billing/apple-products':{},'./proofs':{AppleBillingError:Err},'./review-admission':admission,'./review-operation':operation,
    })[name]??(()=>{throw Error(name);})());
    const calls=[];
    const db={from:()=>{const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:{enabled:true,environment:'Sandbox'},error:null})};return q;},
      rpc:async()=>{throw Error('Review must never use ordinary service writer');}};
    const anchor=core.readReviewSession(context,jwt(),now),a=admission.reviewAdmission(config,now);
    const issued=proof.issueVerifiedReviewCohort(admission.reviewCohortFor(a,config),anchor,now);
    const req=new Request(api+'/api/mobile/purchases/sync',{headers:{'x-hoopcheck-review-cohort':issued}});
    const scoped={rpc:async(name,args)=>{
      calls.push(['signed',name,args]);
      return {error:null,data:name==='app_review_begin_apple_operation'?true:{acknowledged:true,status:'active'}};
    }};
    const writer=operation.reviewWrites(scoped,a,req,anchor);
    const observed={originalTransactionId:'original',transactionId:'tx',purchaseDate:now-1000,appAccountToken:owner};
    let expireDuringStatus=false;
    const provider={environment:'Sandbox',verifyTransaction:async (proof,user)=>{calls.push(['provider',user]);return observed;},
      currentStatus:async()=>{if(expireDuringStatus)process.env.HOOPCHECK_APP_REVIEW_EXPIRES_AT=new Date(now-100).toISOString();return observed;}};
    await assert.rejects(service.synchronizeApple(db,other,'synthetic',provider,writer),{code:'apple_review_unavailable'});
    await assert.rejects(service.synchronizeApple(db,owner,'synthetic',{...provider,environment:'Production'},writer),{code:'apple_review_unavailable'});
    await assert.rejects(service.synchronizeApple(db,owner,'synthetic',provider),/isolated review/);
    assert.deepEqual(calls,[]);
    assert.equal((await service.synchronizeApple(db,owner,'synthetic',provider,writer)).acknowledged,true);
    assert.deepEqual(calls.map(c=>c.slice(0,2)),[['signed','app_review_begin_apple_operation'],['provider',owner],['signed','app_review_commit_apple_operation']]);
    const ticket=calls[0][2].p_ticket, payload=calls[2][2].p_payload;
    assert.deepEqual(JSON.parse(payload).slice(0,7),[1,ticket,owner,session,config.HOOPCHECK_APP_REVIEW_COHORT_GENERATION,calls[0][2].p_expires_at_ms,'record']);
    assert.equal(JSON.parse(payload)[7].p_user,owner);assert.equal(JSON.parse(payload)[7].p_environment,'Sandbox');
    assert.equal(calls[2][2].p_mac,crypto.createHmac('sha256',admission.reviewCohortFor(a,config).key).update('hoopcheck/apple-review/operation/v1\0').update(payload).digest('hex'));
    calls.length=0;expireDuringStatus=true;
    await assert.rejects(service.synchronizeApple(db,owner,'synthetic',provider,writer),{code:'apple_review_unavailable'});
    assert.deepEqual(calls.map(c=>c.slice(0,2)),[['signed','app_review_begin_apple_operation'],['provider',owner]]);
  } finally {
    for(const [k,v] of Object.entries(old))v===undefined?delete process.env[k]:process.env[k]=v;
  }
});

test('review database credentials require exact independent pin and legacy project/role binding',()=>{
  const a=admission.reviewAdmission(config,now),p=(key)=>crypto.createHash('sha256').update(key).digest('hex');
  const legacy=(ref,role)=>'fixture.'+Buffer.from(JSON.stringify({ref,role})).toString('base64url')+'.fixture';
  const ref=new URL(context.database).hostname.split('.')[0],prodRef=new URL(core.PRODUCTION_SUPABASE_ORIGIN).hostname.split('.')[0];
  for(const [kind,role,pin] of [['publishable','anon','HOOPCHECK_APP_REVIEW_PUBLIC_KEY_SHA256'],['service','service_role','HOOPCHECK_APP_REVIEW_SERVICE_KEY_SHA256']]){
    const key=legacy(ref,role);assert.doesNotThrow(()=>admission.requireReviewDatabaseKey(a,key,kind,{...config,[pin]:p(key)}));
    for(const invalid of [legacy(prodRef,role),legacy(ref,'authenticated'),'not-a-key'])assert.throws(()=>admission.requireReviewDatabaseKey(a,invalid,kind,{...config,[pin]:p(invalid)}));
    assert.throws(()=>admission.requireReviewDatabaseKey(a,key,kind,{...config,[pin]:'0'.repeat(64)}));
  }
});

test('dedicated Review gateway denies generic API and protected-page paths before Auth, preserves ordinary and exact method/origin',()=>{
  const env={...config,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture'};
  const issued=proof.issueVerifiedReviewCohort(admission.reviewCohortFor(admission.reviewAdmission(env,now),env),core.readReviewSession(context,jwt(),now),now);
  const req=(path,method='GET',extra={})=>({url:api+path,method,headers:new Headers({Authorization:'Bearer '+jwt(),'x-hoopcheck-review-cohort':issued}),body:null,signal:{aborted:false},...extra});
  assert.equal(admission.reviewDeploymentGateway(req('/api/stripe/checkout','POST'),'/api/stripe/checkout',{},now),'ordinary');
  assert.equal(admission.reviewDeploymentGateway(req('/dashboard'),'/dashboard',{HOOPCHECK_APP_REVIEW_BILLING_ENABLED:'false',HOOPCHECK_APP_REVIEW_COHORT_READY:'false'},now),'ordinary');
  const allowed=[['/api/mobile/review/cohort','POST'],['/api/mobile/bootstrap','GET'],['/api/membership','GET'],['/api/mobile/purchases/config','GET'],['/api/mobile/purchases/intent','POST'],['/api/mobile/purchases/sync','POST']];
  for(const [path,method] of allowed){
    assert.equal(admission.reviewDeploymentGateway(req(path,method),path,env,now),'review');
    for(const otherMethod of ['GET','POST','HEAD','OPTIONS','DELETE','PATCH'].filter(x=>x!==method))assert.equal(admission.reviewDeploymentGateway(req(path,otherMethod),path,env,now),'deny');
    for(const url of [api+path+'?x=1',api+path+'#x',api+path+'/',api+'//'+path.slice(1),api+'/api/../'+path.slice(1),api+'/api/%2e%2e/'+path.slice(1),'https://hoopcheck.online'+path,'https://review.example.com:443'+path,'https://alias.example.com'+path])
      assert.equal(admission.reviewDeploymentGateway(req(path,method,{url}),path,env,now),'deny');
  }
  for(const path of ['/api/apple/notifications','/api/mobile/play/purchases/verify','/api/stripe/checkout','/api/mobile/push/register','/api/account/deletion','/api/media/upload','/api/owner-hq','/api/membership/other','/api/mobile/review/cohort/','/dashboard','/account','/login'])
    for(const method of ['GET','POST'])assert.equal(admission.reviewDeploymentGateway(req(path,method),path,env,now),'deny');
  for(const headers of [new Headers(),new Headers({Authorization:'Bearer '+jwt({sub:other}),'x-hoopcheck-review-cohort':issued}),new Headers({Authorization:'Bearer '+jwt({iss:core.PRODUCTION_SUPABASE_ORIGIN+'/auth/v1'}),'x-hoopcheck-review-cohort':issued}),new Headers({Authorization:'Bearer '+jwt()}),new Headers({Authorization:'Bearer '+jwt(),'x-hoopcheck-review-cohort':'invalid'})])
    assert.equal(admission.reviewDeploymentGateway(req('/api/membership','GET',{headers}),'/api/membership',env,now),'deny');
  assert.equal(admission.reviewDeploymentGateway(req('/api/mobile/review/cohort','POST',{body:{}}),'/api/mobile/review/cohort',env,now),'deny');
  assert.equal(admission.reviewDeploymentGateway(req('/api/membership','GET',{signal:{aborted:true}}),'/api/membership',env,now),'deny');
  for(const extra of [{HOOPCHECK_APP_REVIEW_COHORT_READY:'false'},{HOOPCHECK_APP_REVIEW_ACCOUNT_ID:undefined},{NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_foreign'},{SUPABASE_SERVICE_ROLE_KEY:'sb_secret_foreign'},{VERCEL_ENV:'production'},{VERCEL_TARGET_ENV:'production'},{NEXT_PUBLIC_SUPABASE_URL:core.PRODUCTION_SUPABASE_ORIGIN},{APPLE_IAP_ENVIRONMENT:'Production'},{HOOPCHECK_APP_REVIEW_EXPIRES_AT:new Date(now-1).toISOString()}])
    assert.equal(admission.reviewDeploymentGateway(req('/api/membership'),'/api/membership',{...env,...extra},now),'deny');
  for(const partial of [{HOOPCHECK_APP_REVIEW_COHORT_READY:'true'},{HOOPCHECK_APP_REVIEW_COHORT_GENERATION:'partial'},{HOOPCHECK_APP_REVIEW_PUBLIC_KEY_SHA256:'partial'},{HOOPCHECK_APP_REVIEW_BILLING_ENABLED:'invalid'}])
    assert.equal(admission.reviewDeploymentGateway(req('/api/stripe/checkout','POST'),'/api/stripe/checkout',partial,now),'deny');
});
test('actual proxy rejects a Review generic service route before constructing clients, yet retains live MFA on admitted and ordinary routes',async()=>{
  const env={...config,NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fixture',SUPABASE_SERVICE_ROLE_KEY:'sb_secret_fixture'};
  const prior=Object.fromEntries([...Object.keys(env),'VERCEL_TARGET_ENV'].map(k=>[k,process.env[k]]));
  const issued=proof.issueVerifiedReviewCohort(admission.reviewCohortFor(admission.reviewAdmission(env,now),env),core.readReviewSession(context,jwt(),now),now);
  const calls=[];let mfaRequired=false;
  const nextResponse={json:(body,opts)=>({kind:'json',body,status:opts.status,headers:new Headers(opts.headers),cookies:{set(){}}}),next:()=>({kind:'next',cookies:{getAll:()=>[]}})};
  const proxy=compile('../proxy.ts',name=>({
    './lib/share-card':{attributedShareCardOpen:()=>null},'@supabase/supabase-js':{createClient:(url,key)=>{calls.push(['client',url,key]);return {}}},
    './lib/server/mfa-enforcement':{requestMfaState:async()=>{calls.push(['mfa']);return{required:mfaRequired}}},
    './lib/server/apple/review-admission':admission,'./lib/server/dm-machine-oidc-header.mjs':dmMachineOidcHeader,'./lib/server/apple-step6-machine-header.mjs':appleStep6Header,'@supabase/ssr':{},'next/server':{NextResponse:nextResponse},
    './lib/google-auth':{GOOGLE_SIGNUP_COOKIE:'setup',GOOGLE_SIGNUP_PATH:'/setup',GOOGLE_SIGNUP_ROLE:'pending'}
  })[name]??(()=>{throw Error(name)})());
  const req=(path,method='POST',authorization=jwt())=>({url:api+path,nextUrl:{pathname:path},method,signal:{aborted:false},body:null,headers:new Headers({Authorization:'Bearer '+authorization,'x-hoopcheck-review-cohort':issued}),cookies:{getAll:()=>[]}});
  try{
    Object.assign(process.env,env);
    const dmPath=dmMachineOidcHeader.DM_MACHINE_OIDC_PATH;
    const dmReq=({mixed=false}={})=>({...req(dmPath),headers:new Headers({[dmMachineOidcHeader.DM_MACHINE_OIDC_HEADER]:'fixture.payload.signature',...(mixed?{Authorization:'Bearer '+jwt()}:{})})});
    const appleReq=(mixed=false)=>({...req(appleStep6Header.APPLE_STEP6_PATH),headers:new Headers({[appleStep6Header.APPLE_STEP6_HEADER]:'fixture.payload.signature',...(mixed?{Authorization:'Bearer '+jwt()}:{})})});
    assert.equal((await proxy.proxy(appleReq())).status,403);assert.deepEqual(calls,[]);
    const dmDenied=await proxy.proxy(dmReq());assert.equal(dmDenied.status,403);assert.match(dmDenied.headers.get('Cache-Control'),/no-store/);assert.deepEqual(calls,[]);
    const denied=await proxy.proxy(req('/api/stripe/checkout'));assert.equal(denied.status,403);assert.match(denied.headers.get('Cache-Control'),/no-store/);assert.deepEqual(calls,[]);
    assert.equal((await proxy.proxy(req('/api/membership','GET',jwt({iss:core.PRODUCTION_SUPABASE_ORIGIN+'/auth/v1'})))).status,403);assert.deepEqual(calls,[]);
    assert.equal((await proxy.proxy(req('/api/membership','GET'))).kind,'next');assert.deepEqual(calls.map(x=>x[0]),['client','mfa']);
    calls.length=0;mfaRequired=true;assert.equal((await proxy.proxy(req('/api/membership','GET'))).status,403);assert.deepEqual(calls.map(x=>x[0]),['client','mfa']);
    calls.length=0;mfaRequired=false;for(const k of Object.keys(env).filter(x=>x.startsWith('HOOPCHECK_APP_REVIEW_')))delete process.env[k];
    assert.equal((await proxy.proxy(appleReq())).kind,'next');assert.deepEqual(calls,[]);
    assert.equal((await proxy.proxy(appleReq(true))).status,401);assert.deepEqual(calls,[]);
    assert.equal((await proxy.proxy(dmReq())).kind,'next');assert.deepEqual(calls,[]);
    assert.equal((await proxy.proxy(dmReq({mixed:true}))).status,401);assert.deepEqual(calls,[]);
    assert.equal((await proxy.proxy(req('/api/stripe/checkout'))).kind,'next');assert.deepEqual(calls.map(x=>x[0]),['client','mfa']);
  }finally{for(const [k,v] of Object.entries(prior))v===undefined?delete process.env[k]:process.env[k]=v;}
});

test('review billing reads use only the scalar allowlisted RPC; no caller owner, relation or fallback',async()=>{
 const calls=[];const scoped={rpc:async(name,args)=>{calls.push([name,args]);return {data:null,error:Error('unavailable')};},
  from:()=>{throw Error('raw relation forbidden')}};
 for(const kind of ['profile','membership','config','deletion','stripe']){
  const response=await admission.reviewBillingRead(scoped,kind);
  assert.equal(response.error.message,'unavailable');
 }
 assert.deepEqual(calls.map(([name,args])=>[name,args.p_kind]),['profile','membership','config','deletion','stripe'].map(k=>['app_review_own_billing_read',k]));
 await assert.rejects(admission.reviewBillingRead(scoped,'feed_posts'),/isolated review/);
 assert.equal(calls.length,5);
});

test('Test-only scalar candidate preserves the existing hook and never permits raw relation paths',()=>{
 const sql=readFileSync(new URL('../supabase/candidates/appstore_review_scalar_data_boundary_test_rehearsal_only.sql',import.meta.url),'utf8');
 assert.match(sql,/^ROLLBACK;\s*$/m);
 assert.doesNotMatch(sql,/^COMMIT;/m);
 assert.match(sql,/RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER/);
 assert.match(sql,/PERFORM hoopcheck_security\.require_mfa\(\);[\s\S]*?active_caller_session\(\)/);
 const after=sql.split('CREATE OR REPLACE FUNCTION hoopcheck_security.require_mfa_and_deletion_access()')[1];
 assert.ok(after);
 const paths=[...after.matchAll(/'\/rpc\/([a-z_]+)'/g)].map(match=>match[1]);
 assert.deepEqual(paths,['confirm_active_account_session','get_current_user_admin_role','app_review_bind_session_lease','app_review_has_session_lease','app_review_begin_apple_operation','app_review_commit_apple_operation','app_review_own_billing_read']);
 assert.match(after,/request\.method',true\) IS DISTINCT FROM 'POST'/);
});
