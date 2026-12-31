import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import ts from 'typescript';
import * as crypto from 'node:crypto';
function compile(path, imports, schedule = setTimeout) {
  const source = ts.transpileModule(readFileSync(new URL(path, import.meta.url), 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const compiled = { exports: {} };
  new Function('require', 'module', 'exports', 'setTimeout', source)(imports, compiled, compiled.exports, schedule);
  return compiled.exports;
}
const membership = compile('../lib/membership-tier.ts', () => { throw new Error('Unexpected import'); });
const reviewContext=compile('../lib/auth/apple-review-context.ts',()=>{throw Error('Unexpected import')});
const cohortProof=compile('../lib/server/apple/review-cohort-proof.ts',name=>{assert.equal(name,'node:crypto');return crypto});
const reviewAdmission=compile('../lib/server/apple/review-admission.ts',name=>name==='../../auth/apple-review-context'?reviewContext:name==='./review-cohort-proof'?cohortProof:name==='node:crypto'?crypto:(()=>{throw Error(name)})());
const mfaCore=compile('../lib/auth/mfa-core.ts',()=>{throw Error('Unexpected import')});
const id = '11111111-1111-4111-8111-111111111111';
function fixture(options = {}) {
  const calls = [];
  const user = { id, email: 'private@example.test', email_confirmed_at:new Date().toISOString(), is_anonymous:false, user_metadata: { account_type: 'admin', isAdmin: true } };
  const db = {
    auth: { getUser: async token => { calls.push(['getUser', token]); if (options.authGate) await options.authGate(); return { data: { user }, error: options.authError ?? (options.invalid ? new Error('Rejected token') : null) }; } },
    from(table) { assert.notEqual(Boolean(options.reviewProof),true,"Review must not use raw relations"); const chain = { select(columns) { calls.push(['select',table,columns]); return chain; }, eq(key,value) { calls.push(['eq',table,key,value]); return chain; }, async maybeSingle() {
      if (table === "profiles" && options.profileGate) await options.profileGate();
      return { data: table === 'apple_billing_config' ? (options.reviewDbConfig||{enabled:true,environment:'Sandbox'}) : table === 'profiles' ? (options.noProfile ? null : { account_type: options.accountType || 'player', display_name: 'Fixture', player_verified: true }) : (options.subscription || null), error: options.missingEntitlements && table === 'membership_entitlements' ? { code: '42P01', message: 'relation membership_entitlements does not exist' } : options.postgrestError ?? (options.queryError ? new Error('private database error') : null) };
    } }; return chain; },
    rpc: async (name,args) => { calls.push(['rpc',name]); if(name==='app_review_own_billing_read'){
      assert.ok(options.reviewProof);calls.push(['review-read',args.p_kind]);
      if(options.reviewReadError)return {data:null,error:{code:'PGRST202'}};
      if(args.p_kind==='config')return {data:options.reviewDbConfig||{enabled:true,environment:'Sandbox'},error:null};
      if(args.p_kind==='profile')return {data:options.noProfile?null:{account_type:options.accountType||'player',display_name:'Fixture',player_verified:true},error:null};
      if(args.p_kind==='membership')return {data:options.subscription||null,error:null};
      throw Error('Unexpected reviewer projection');
    } if(name==='app_review_has_session_lease'){calls.push(['lease',args]);return {data:options.reviewLease!==false && !(options.revokeReviewLeaseAfterRead&&calls.filter(c=>c[0]==='lease').length>1),error:options.reviewLeaseError??null};} if(name==='confirm_active_account_session')return {data:options.activeReviewSession!==false,error:null}; return { data: options.role ?? null, error: options.roleError ? new Error('Role unavailable') : null }; },
  };
  const { GET } = compile('../app/api/mobile/bootstrap/route.ts', name => {
    if (name === 'next/server') return { NextResponse: { json: (body, init) => Response.json(body, init) } };
    if (name === '@supabase/supabase-js') return { createClient: (...args) => { calls.push(['client',...args]); return db; } };
    if (name === '../../../../lib/membership-tier') return membership;
    if (name === '../../../../lib/auth/mfa-core') return mfaCore;
    if (name === '../../../../lib/server/apple/review-admission') return reviewAdmission;
    if (name === '../../../../lib/ambassador/mobile-access') return { mobileWorkspaceAccess: async (_scoped, _bearer, _owner, profileRead, signal) => {
      calls.push(["workspace"]);
      if (options.verifySharedProfile) options.verifySharedProfile(await profileRead);
      if (options.workspaceGate) await options.workspaceGate(signal);
      return options.workspaces || { owner: false, ambassador: false };
    } };
    throw new Error(`Unexpected import ${name}`);
  }, options.schedule);
  process.env.NEXT_PUBLIC_SUPABASE_URL = options.database || 'https://fixture.supabase.co';
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = options.reviewProof || options.api ? 'sb_publishable_fixture' : 'fixture-publishable';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'never-use-this-secret';
  return { calls, get: authorization => GET(new Request((options.api||'https://fixture.example')+'/api/mobile/bootstrap', { headers: authorization ? { authorization,...(options.reviewProof?{'x-hoopcheck-review-cohort':options.reviewProof}:{}) } : {} })) };
}
test('anonymous and malformed auth cannot start database reads', async () => {
  for (const header of [undefined, 'Basic fixture', 'Bearer token extra', 'Bearer ' + 'x'.repeat(16385)]) {
    const f = fixture(); const response = await f.get(header);
    assert.equal(response.status,401); assert.deepEqual(f.calls,[]);
    assert.equal(response.headers.get('cache-control'),'private, no-store');
  }
});
test('invalid bearer is verified by Auth and cannot query membership', async () => {
  const f = fixture({invalid:true});
  assert.equal((await f.get('Bearer fixture-token')).status,401);
  assert.equal(f.calls.some(c=>c[0]==='select'||c[0]==='workspace'),false);
});
test('scoped reads use verified identity and never service credentials or metadata roles', async () => {
  const f = fixture(); const response = await f.get('Bearer fixture-token'); const data = await response.json();
  assert.equal(response.status,200); assert.equal(data.entitlements.canReadHoopFeed,false);
  assert.deepEqual(data.user,{id,displayName:'Fixture',accountType:'player'});
  assert.ok(f.calls.some(c=>JSON.stringify(c)===JSON.stringify(['eq','profiles','id',id])));
  assert.ok(f.calls.some(c=>JSON.stringify(c)===JSON.stringify(['eq','membership_entitlements','user_id',id])));
  const client = f.calls.find(c=>c[0]==='client');
  assert.equal(client[2],'fixture-publishable'); assert.equal(client[3].global.headers.Authorization,'Bearer fixture-token');
  assert.equal(JSON.stringify(data).includes('private@example.test'),false);
  assert.equal(JSON.stringify(f.calls).includes('never-use-this-secret'),false);
});
test('canonical expiry and independently verified admin rules govern entitlements', async () => {
  const active = {plan:'pro',status:'active',current_period_end:'2099-01-01T00:00:00Z'};
  const paid = await (await fixture({subscription:active}).get('Bearer fixture')).json();
  assert.equal(paid.entitlements.canReadHoopFeed,true);
  const expired = await (await fixture({subscription:{...active,current_period_end:'2000-01-01T00:00:00Z'}}).get('Bearer fixture')).json();
  assert.equal(expired.entitlements.canReadHoopFeed,false);
  const forged = await (await fixture({accountType:'admin'}).get('Bearer fixture')).json();
  assert.equal(forged.entitlements.hasPaidMembership,false);
  const verified = await (await fixture({role:'admin'}).get('Bearer fixture')).json();
  assert.equal(verified.entitlements.tier,'premium');
});
test('database and role failures deny access without leaking errors', async () => {
  for (const options of [{queryError:true},{roleError:true}]) {
    const response = await fixture(options).get('Bearer fixture'); assert.equal(response.status,503);
    assert.equal((await response.text()).includes('private database'),false);
  }
  assert.equal((await fixture({noProfile:true}).get('Bearer fixture')).status,409);
});

test('missing membership entitlement relation fails closed without leaking database details', async () => {
  const f = fixture({ missingEntitlements: true });
  const response = await f.get('Bearer fixture-token');
  assert.equal(response.status, 503);
  const body = await response.text();
  assert.equal(body.includes('42P01'), false);
  assert.equal(body.includes('membership_entitlements'), false);
  assert.equal(body.includes('Fixture'), false);
  assert.ok(f.calls.some(c => c[0] === 'select' && c[1] === 'membership_entitlements'));
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
});

test('HQ grants are additive and do not change canonical membership access', async () => {
  const subscription = {plan:'premium',status:'active',current_period_end:'2099-01-01T00:00:00Z'};
  for (const workspaces of [{owner:true,ambassador:false},{owner:false,ambassador:true}]) {
    const f = fixture({subscription,workspaces});
    const response = await f.get('Bearer fixture');
    assert.equal(response.status,200);
    const data = await response.json();
    assert.deepEqual(data.workspaces,workspaces);
    assert.equal(data.entitlements.tier,'premium');
    assert.ok(f.calls.some(c=>c[0]==='select'&&c[1]==='membership_entitlements'));
    assert.equal(f.calls.some(c=>c[0]==='select'&&c[1]==='subscriptions'),false);
    const free = await (await fixture({workspaces}).get('Bearer fixture')).json();
    assert.deepEqual(free.workspaces,workspaces);
    assert.equal(free.entitlements.hasPaidMembership,false);
  }
});

test('temporary Auth failures deny access without treating the session as invalid', async () => {
  for (const authError of [
    { name: 'AuthRetryableFetchError', status: 0 },
    { code: 'request_timeout' },
    { code: 'over_request_rate_limit' },
    { status: 408 }, { status: 429 }, { status: 502 }, { status: 503 }
  ]) {
    const f = fixture({ authError: { ...authError, message: 'private upstream details' } });
    const response = await f.get('Bearer fixture-token');
    assert.equal(response.status, 503);
    assert.equal(response.headers.get('cache-control'), 'private, no-store');
    const body = await response.json();
    assert.equal(body.code, 'ACCOUNT_SERVICE_UNAVAILABLE');
    assert.match(body.reference, /^[0-9a-f-]{36}$/i);
    assert.equal(JSON.stringify(body).includes('private upstream details'), false);
    assert.equal(f.calls.some(c => c[0] === 'select' || c[0] === 'rpc'), false);
  }
});
test('explicit invalid authentication still fails closed with 401', async () => {
  const f = fixture({ authError: { code: 'bad_jwt', status: 401 } });
  const response = await f.get('Bearer fixture-token');
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, 'AUTH_INVALID');
  assert.equal(f.calls.some(c => c[0] === 'select' || c[0] === 'rpc'), false);
});

test("a verified token expiring before PostgREST preserves bounded refresh recovery", async () => {
  const bearer = (exp, issuer = "https://fixture.supabase.co/auth/v1") =>
    "Bearer header." + Buffer.from(JSON.stringify({exp,iss:issuer,aud:"authenticated",role:"authenticated"})).toString("base64url") + ".signature";
  const now = Math.floor(Date.now() / 1000);
  for (const code of ["PGRST301", "PGRST303"]) {
    const response = await fixture({postgrestError:{code}}).get(bearer(now-1));
    assert.equal(response.status, 401);
    assert.equal((await response.json()).code, "SESSION_EXPIRED");
  }
  for (const [token,code] of [[bearer(now+60),"PGRST301"],[bearer(now-1),"42501"],[bearer(now-1,"https://wrong.example/auth/v1"),"PGRST303"]]) {
    assert.equal((await fixture({postgrestError:{code}}).get(token)).status,503);
  }
  const revoked=await fixture({authError:{code:"session_not_found",status:401}}).get(bearer(now-1));
  assert.equal((await revoked.json()).code,"AUTH_INVALID");
});


test("account and workspace checks overlap after bearer verification, without dropping grants", async () => {
  let finishProfile;
  const profileGate = new Promise(resolve => { finishProfile = resolve; });
  let finishWorkspace;
  const workspaceGate = new Promise(resolve => { finishWorkspace = resolve; });
  const f = fixture({ profileGate: () => profileGate, workspaceGate: () => workspaceGate, workspaces: { owner: true, ambassador: false } });
  const result = f.get("Bearer fixture");
  let returned = false;
  void result.then(() => { returned = true; });
  try {
    await new Promise(resolve => setImmediate(resolve));
    const started = f.calls.filter(([name]) => name !== "client");
    assert.equal(started[0]?.[0], "getUser");
    assert.ok(started.some(([name]) => name === "workspace"), "workspace must start while profile is still pending");
    assert.ok(started.some(([name, table]) => name === "select" && table === "profiles"), "profile must start while workspace is still pending");
    assert.equal(returned, false);
  } finally {
    finishProfile(); finishWorkspace();
  }
  const response = await result;
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).workspaces, { owner: true, ambassador: false });
});

test("profile failure does not wait for workspace lookup, and a workspace failure denies only workspace grants", async () => {
  const response = await fixture({ queryError: true, workspaceGate: () => new Promise(() => {}) }).get("Bearer fixture");
  assert.equal(response.status, 503);
  const f = fixture({ workspaceGate: () => Promise.reject(Error("test transport failed")) });
  const healthy = await f.get("Bearer fixture");
  assert.equal(healthy.status, 200);
  assert.deepEqual((await healthy.json()).workspaces, { owner: false, ambassador: false });
});

test('bootstrap shares exactly one fresh identity-bound profile read without exposing moderation', async () => {
 const f=fixture({verifySharedProfile: result=>assert.equal(result.data.display_name,'Fixture')});
 const response=await f.get('Bearer fixture');
 assert.equal(response.status,200);
 assert.equal(response.headers.get('cache-control'),'private, no-store');
 const reads=f.calls.filter(call=>call[0]==='select'&&call[1]==='profiles');
 assert.equal(reads.length,1);
 assert.ok(reads[0][2].split(',').includes('moderation_status'));
 assert.ok(f.calls.some(call=>call[0]==='eq'&&call[1]==='profiles'&&call[2]==='id'&&call[3]===id));
 assert.doesNotMatch(await response.text(),/moderation_status/);
});

test("hanging upstream auth or entitlement reads return a private 503 and never grant access", async () => {
  for (const stage of ["authGate", "profileGate"]) {
    const stalled = () => new Promise(() => {});
    const f = fixture({ [stage]: stalled, schedule: (cb) => setTimeout(cb, 10) });
    const r = await f.get("Bearer fixture-token");
    assert.equal(r.status, 503);
    assert.equal(r.headers.get("cache-control"), "private, no-store");
    const body = await r.json();
    assert.equal(body.code, "ACCOUNT_SERVICE_UNAVAILABLE");
    assert.match(body.reference, /^[0-9a-f-]{36}$/i);
    assert.equal(body.user, undefined);
    assert.equal(body.entitlements, undefined);
    if (stage === "authGate") assert.equal(f.calls.some(([name]) => name === "select"), false);
  }
});

test("a hanging optional workspace cannot block verified membership or grant workspace access", async () => {
  let signal;
  const f = fixture({
    subscription: { plan: "pro", status: "active", current_period_end: "2099-01-01T00:00:00Z" },
    workspaceGate: observed => { signal = observed; return new Promise(() => {}); },
    schedule: (cb, ms) => setTimeout(cb, ms === 1000 ? 10 : ms),
  });
  const r = await f.get("Bearer fixture-token");
  const body = await r.json();
  assert.equal(r.status, 200);
  assert.equal(body.entitlements.tier, "pro");
  assert.deepEqual(body.workspaces, { owner: false, ambassador: false });
  assert.equal(signal.aborted, true);
});

test("isolated review bootstrap enforces genuine account admission and returns actual scoped projection",async()=>{
  const now=Date.now(),api="https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app";
  const config={HOOPCHECK_APP_REVIEW_BILLING_ENABLED:"true",HOOPCHECK_APP_REVIEW_ACCOUNT_ID:id,
    HOOPCHECK_APP_REVIEW_EXPIRES_AT:new Date(now+3600000).toISOString(),HOOPCHECK_APP_REVIEW_API_ORIGIN_MODE:"vercel-generated-deployment-v1",VERCEL_PROJECT_ID:"prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz",VERCEL_DEPLOYMENT_ID:"dpl_UnitImmutableFixture123456",VERCEL_URL:new URL(api).hostname,APPLE_IAP_ENABLED:"true",APPLE_IAP_ENVIRONMENT:"Sandbox",VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"preview",HOOPCHECK_APP_REVIEW_COHORT_READY:"true",HOOPCHECK_APP_REVIEW_COHORT_GENERATION:"fixture-generation-001",HOOPCHECK_APP_REVIEW_COHORT_HMAC_KEY:Buffer.alloc(32,7).toString("base64"),HOOPCHECK_APP_REVIEW_PUBLIC_KEY_SHA256:crypto.createHash("sha256").update("sb_publishable_fixture").digest("hex")};
  const previous=Object.fromEntries(Object.keys(config).map(k=>[k,process.env[k]]));
  Object.assign(process.env,config);
  const fixtureOptions={database:reviewContext.REVIEW_SUPABASE_ORIGIN,api};
  const claims={iss:reviewContext.REVIEW_SUPABASE_ORIGIN+"/auth/v1",sub:id,session_id:"22222222-2222-4222-8222-222222222222",
    aud:"authenticated",role:"authenticated",is_anonymous:false,aal:"aal1",iat:Math.floor(now/1000)-1,exp:Math.floor(now/1000)+1000};
  const token=(extra={})=>"Bearer head."+Buffer.from(JSON.stringify({...claims,...extra})).toString("base64url")+".signature";
  try {
    const missing=fixture(fixtureOptions);assert.equal((await missing.get(token())).status,403);assert.deepEqual(missing.calls,[]);
    const a=reviewAdmission.reviewAdmission(process.env,now);
    fixtureOptions.reviewProof=cohortProof.issueVerifiedReviewCohort(reviewAdmission.reviewCohortFor(a,process.env),reviewContext.readReviewSession(a.context,token().slice(7),now),now);
    for(const bad of [token({iss:reviewContext.PRODUCTION_SUPABASE_ORIGIN+"/auth/v1"}),token({sub:"33333333-3333-4333-8333-333333333333"})]){
      const f=fixture(fixtureOptions);assert.equal((await f.get(bad)).status,403);assert.deepEqual(f.calls,[]);
    }
    const stale=fixture({...fixtureOptions,activeReviewSession:false});assert.equal((await stale.get(token())).status,403);
    assert.equal(stale.calls.some(c=>c[0]==="select"),false);
    for(const opts of [{reviewLease:false},{reviewLeaseError:{code:"PGRST202"}}]){
      const disabled=fixture({...fixtureOptions,...opts});assert.equal((await disabled.get(token())).status,403);
      assert.equal(disabled.calls.some(c=>c[0]==="select"),false);
    }
    const revoked=fixture({...fixtureOptions,revokeReviewLeaseAfterRead:true});assert.equal((await revoked.get(token())).status,403);
    assert.equal(revoked.calls.filter(c=>c[0]==="lease").length,2);
    const staff=fixture({...fixtureOptions,role:"admin"});assert.equal((await staff.get(token())).status,403);
    const wrongDb=fixture({...fixtureOptions,reviewDbConfig:{enabled:true,environment:"Production"}});assert.equal((await wrongDb.get(token())).status,403);
    const wrongSource=fixture({...fixtureOptions,subscription:{plan:"premium",provider:"manual",status:"active"}});assert.equal((await wrongSource.get(token())).status,403);
    const free=fixture(fixtureOptions);const freeResponse=await free.get(token());assert.equal(freeResponse.status,200);
    assert.equal((await freeResponse.json()).entitlements.tier,"free");assert.equal(free.calls.some(c=>c[0]==="workspace"),false);
    const pro=fixture({...fixtureOptions,subscription:{plan:"pro",provider:"apple",status:"active",current_period_end:new Date(now+3600000).toISOString()}});
    const proResponse=await pro.get(token());assert.equal(proResponse.status,200);
    const body=await proResponse.json();assert.equal(body.entitlements.tier,"pro");
    assert.deepEqual(body.workspaces,{owner:false,ambassador:false});
    assert.deepEqual(pro.calls.filter(c=>c[0]==="review-read"),[["review-read","config"],["review-read","profile"],["review-read","membership"]]);
    assert.equal(pro.calls.some(c=>c[0]==="select"),false);
    const missingRead=fixture({...fixtureOptions,reviewReadError:true});assert.equal((await missingRead.get(token())).status,403);
    assert.equal(missingRead.calls.some(c=>c[0]==="select"),false);
    assert.equal(pro.calls.some(c=>c[0]==="workspace"),false);
    const verified=cohortProof.verifyReviewCohort(reviewAdmission.reviewCohortFor(a,process.env),reviewContext.readReviewSession(a.context,token().slice(7),now),fixtureOptions.reviewProof,now);
    assert.deepEqual(pro.calls.filter(c=>c[0]==="lease"),Array.from({length:2},()=>["lease",{p_generation:config.HOOPCHECK_APP_REVIEW_COHORT_GENERATION,p_expires_at_ms:verified.expiresAt}]));
  }finally{for(const[k,v]of Object.entries(previous))v===undefined?delete process.env[k]:process.env[k]=v;}
});
