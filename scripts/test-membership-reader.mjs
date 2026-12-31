import assert from 'node:assert/strict';import{test}from'node:test';import{readFileSync}from'node:fs';import ts from'typescript';import * as crypto from'node:crypto';
function compile(path,imports=()=>{throw Error('Unexpected dependency');}){const out={exports:{}};const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;new Function('require','module','exports',code)(imports,out,out.exports);return out.exports;}
const membership=compile('../lib/billing/membership.ts');const mfaCore=compile('../lib/auth/mfa-core.ts');const{createMembershipReader}=compile('../lib/billing/client-membership-core.ts',name=>name==='./membership'||name==='./membership.ts'?membership:name.endsWith('mfa-core.ts')?mfaCore:null);
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222';
const subscription={plan:'premium',status:'active',access_status:'premium',current_period_end:'2099-01-01T00:00:00Z',cancel_at_period_end:false,billing_interval:'year',provider:'apple'};
const deferred=()=>{let resolve;const promise=new Promise(yes=>{resolve=yes;});return{promise,resolve};};
function fixture(options={}){let user=owner,token='captured-token',calls=0;const reader=createMembershipReader({session:async()=>options.session?options.session():({data:{session:{user:{id:user},access_token:token}},error:null}),request:async(...args)=>{calls++;return options.request?options.request(...args):Response.json({owner:user,subscription});}});return{reader,calls:()=>calls,session:(id,nextToken)=>{user=id;if(nextToken)token=nextToken;},invalidate:()=>reader.invalidate()};}
test('website access uses the verified effective provider and authenticated private uncached request',async()=>{let call;const f=fixture({request:async(...args)=>{call=args;return Response.json({owner,subscription});}});const result=await f.reader.read(owner);assert.equal(result.error,null);assert.equal(result.data.provider,'apple');assert.equal(call[0],'/api/membership');assert.equal(call[1].headers.Authorization,'Bearer captured-token');assert.equal(call[1].cache,'no-store');assert.equal(call[1].redirect,'error');});
test('concurrent components deduplicate an in-flight owner/token read without retaining a stale result cache',async()=>{const pending=deferred(),f=fixture({request:async()=>pending.promise});const a=f.reader.read(owner),b=f.reader.read(owner);await new Promise(resolve=>setImmediate(resolve));assert.equal(f.calls(),1);pending.resolve(Response.json({owner,subscription}));assert.deepEqual(await Promise.all([a,b]),[{data:subscription,error:null},{data:subscription,error:null}]);await f.reader.read(owner);assert.equal(f.calls(),2);});
test('an old account result cannot survive switching away and back',async()=>{const pending=deferred(),f=fixture({request:async()=>pending.promise});const work=f.reader.read(owner);await new Promise(resolve=>setImmediate(resolve));f.session(other);f.invalidate();f.session(owner);f.invalidate();pending.resolve(Response.json({owner,subscription}));const result=await work;assert.equal(result.data,null);assert.match(result.error.message,/account changed/);});
test('a same-owner token transition invalidates a response even before an Auth listener is notified',async()=>{const pending=deferred(),f=fixture({request:async()=>pending.promise});const work=f.reader.read(owner);await new Promise(resolve=>setImmediate(resolve));f.session(owner,'replacement-token');pending.resolve(Response.json({owner,subscription}));assert.ok((await work).error);});
test('invalid proof shapes, a foreign response owner and service errors never grant access',async()=>{for(const payload of [{owner:other,subscription},{owner,subscription:{...subscription,provider:'admin'}},{owner,subscription:{...subscription,current_period_end:'bad'}},{owner}]){const f=fixture({request:async()=>Response.json(payload)});const result=await f.reader.read(owner);assert.equal(result.data,null);assert.ok(result.error);}for(const status of[401,403,503])assert.ok((await fixture({request:async()=>Response.json({}, {status})}).reader.read(owner)).error);});
test('a hung credential read recovers without a network call or abandoning any credential write',async t=>{t.mock.timers.enable({apis:['setTimeout']});try{const f=fixture({session:()=>new Promise(()=>{})});const work=f.reader.read(owner);await Promise.resolve();t.mock.timers.tick(10001);const result=await work;assert.equal(result.data,null);assert.ok(result.error);assert.equal(f.calls(),0);}finally{t.mock.timers.reset();}});
test('unpaid membership is a verified null result; malformed and cross-account requests never reach the API',async()=>{const f=fixture({request:async()=>Response.json({owner,subscription:null})});assert.deepEqual(await f.reader.read(owner),{data:null,error:null});const denied=fixture();for(const id of['invalid',other])assert.ok((await denied.reader.read(id)).error);assert.equal(denied.calls(),0);});
test('HTML, empty and truncated JSON responses fail closed and allow a fresh retry',async()=>{
 for(const body of ['<html>Gateway unavailable</html>','', '{"owner":']){
  let broken=true;
  const f=fixture({request:async()=>broken?new Response(body,{status:200,headers:{'content-type':'text/html'}}):Response.json({owner,subscription})});
  const failed=await f.reader.read(owner);
  assert.equal(failed.data,null);assert.ok(failed.error);
  broken=false;
  const recovered=await f.reader.read(owner);
  assert.equal(recovered.error,null);assert.equal(recovered.data.provider,'apple');
 }
});


// Legacy API preservation: validate the server projection, not only its consumer.
class FixtureAppleError extends Error { constructor(code,status,message){super(message);this.code=code;this.status=status;} }
const context=compile('../lib/auth/apple-review-context.ts');
const reviewAdmission=compile('../lib/server/apple/review-admission.ts',name=>name==='../../auth/apple-review-context'?context:name==='./review-cohort-proof'?compile('../lib/server/apple/review-cohort-proof.ts',n=>n==='node:crypto'?crypto:null):name==='node:crypto'?crypto:null);
const cohortProof=compile('../lib/server/apple/review-cohort-proof.ts',name=>name==='node:crypto'?crypto:null);
const reviewOperation=compile('../lib/server/apple/review-operation.ts',name=>name==='server-only'?{}:name==='./review-admission'?reviewAdmission:name==='node:crypto'?crypto:null);
const serverMembership=compile('../lib/server/apple/membership.ts',name=>{
 if(name==='server-only')return {};
 if(name==='../../billing/membership')return membership;
 if(name==='./proofs')return {AppleBillingError:FixtureAppleError,appleServices:()=>{throw Error('Disabled provider must not be called');}};
 if(name==='./review-admission')return reviewAdmission;
 if(name==='./review-operation')return reviewOperation;
 if(name==='./service')return {refreshAppleMemberships:()=>{throw Error('Disabled provider must not refresh');}};
 throw Error(name);
});
function membershipServerFixture(row,options={}){
 const calls=[];
 const db={from(table){if(table==='apple_memberships'&&options.review){return{select(){return this},eq(){return this},order(){return this},async limit(){return{data:[],error:null}}}}assert.equal(table,'apple_billing_config');return {select(){return this;},eq(){return this;},async maybeSingle(){return {data:options.missingConfig?null:options.config??{enabled:false,environment:null},error:null};}};}};
 const scoped={rpc:async(name,args)=>{if(name==='app_review_own_billing_read'){assert.equal(options.review,true);assert.deepEqual(args,{p_kind:'membership'});calls.push(name);return{data:row,error:options.readError?Error('PRIVATE'):null}}assert.equal(name,'app_review_has_session_lease');return {data:options.lease!==false,error:null}},from(table){assert.notEqual(options.review,true,'review must not use a raw relation');assert.equal(table,'membership_entitlements');calls.push(table);return {select(){return this;},eq(key,value){assert.equal(key,'user_id');assert.equal(value,owner);return this;},async maybeSingle(){return {data:row,error:options.readError?Error('PRIVATE'):null};}};}};
 const writer=options.makeWriter?.(scoped);return {calls,read:()=>serverMembership.readEffectiveMembership(scoped,db,owner,writer)};
}
test('server membership preserves canonical legacy projection and never returns extra fields',async()=>{
 for(const provider of ['stripe','manual','apple']){
  const expected={...subscription,provider};
  const f=membershipServerFixture({...expected,stripe_subscription_id:'PRIVATE'});
  assert.deepEqual(await f.read(),expected);assert.deepEqual(f.calls,['membership_entitlements']);
 }
 assert.equal(await membershipServerFixture(null).read(),null);
});
test('server membership rejects malformed rows, missing config and read errors instead of returning free access',async()=>{
 for(const [row,options] of [[{...subscription,provider:'unknown'},{}],[{...subscription,billing_interval:'unknown'},{}],[subscription,{missingConfig:true}],[null,{readError:true}]]){
  await assert.rejects(membershipServerFixture(row,options).read(),error=>error.status===503&&!error.message.includes('PRIVATE'));
 }
});


test('malformed billing activation settings never permit an entitlement read',async()=>{
 for(const config of [{enabled:'false',environment:null},{enabled:true,environment:null},{enabled:true,environment:'unknown'}]){
  const f=membershipServerFixture(subscription,{config});
  await assert.rejects(f.read(),error=>error.status===503);
  assert.deepEqual(f.calls,[]);
 }
});

test('isolated reviewer membership read is Apple Sandbox sourced and cannot reveal other providers',async()=>{
 const now=Date.now(),api='https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app';
 const config={HOOPCHECK_APP_REVIEW_BILLING_ENABLED:'true',HOOPCHECK_APP_REVIEW_ACCOUNT_ID:owner,
   HOOPCHECK_APP_REVIEW_EXPIRES_AT:new Date(now+3600000).toISOString(),HOOPCHECK_APP_REVIEW_API_ORIGIN_MODE:'vercel-generated-deployment-v1',VERCEL_PROJECT_ID:'prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz',VERCEL_DEPLOYMENT_ID:'dpl_UnitImmutableFixture123456',VERCEL_URL:new URL(api).hostname,APPLE_IAP_ENABLED:'true',APPLE_IAP_ENVIRONMENT:'Sandbox',
   NEXT_PUBLIC_SUPABASE_URL:context.REVIEW_SUPABASE_ORIGIN,VERCEL_ENV:'preview',VERCEL_TARGET_ENV:'preview',HOOPCHECK_APP_REVIEW_COHORT_READY:'true',HOOPCHECK_APP_REVIEW_COHORT_GENERATION:'fixture-generation-001',HOOPCHECK_APP_REVIEW_COHORT_HMAC_KEY:Buffer.alloc(32,7).toString('base64')};
 const previous=Object.fromEntries(Object.keys(config).map(k=>[k,process.env[k]]));
 Object.assign(process.env,config);
 try{
  const a=reviewAdmission.reviewAdmission(config),anchor={owner,session:other,expiresAt:now+600000};
  const proof=cohortProof.issueVerifiedReviewCohort(reviewAdmission.reviewCohortFor(a,config),anchor,now);
  const req=new Request(api+'/api/membership',{headers:{'x-hoopcheck-review-cohort':proof}});
  const options={config:{enabled:true,environment:'Sandbox'},review:true,makeWriter:scoped=>reviewOperation.reviewWrites(scoped,a,req,anchor)};
  await assert.rejects(membershipServerFixture(subscription,{...options,makeWriter:undefined}).read(),/isolated review/);
  await assert.rejects(membershipServerFixture(subscription,{...options,lease:false}).read());
  const reviewFixture=membershipServerFixture(subscription,options);
  assert.equal((await reviewFixture.read()).provider,'apple');
  assert.deepEqual(reviewFixture.calls,['app_review_own_billing_read']);
  assert.equal(await membershipServerFixture(null,options).read(),null);
  for(const provider of ['manual','stripe','google_play'])await assert.rejects(membershipServerFixture({...subscription,provider},options).read());
  await assert.rejects(membershipServerFixture(subscription,{...options,config:{enabled:true,environment:'Production'}}).read());
 }finally{for(const[k,v]of Object.entries(previous))v===undefined?delete process.env[k]:process.env[k]=v;}
});
