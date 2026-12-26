import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountDiagnosticSummary, NativeAccountEndpointError, loadNativeAccountForSession, parseNativeAccount, requestNativeAccount, sessionBelongsToAccount } from '../src/native/accountClient.ts';
const input = {user:{id:'11111111-1111-4111-8111-111111111111',displayName:'Fixture',accountType:'player',email:'private@example.test'},entitlements:{tier:'pro',hasPaidMembership:true,canReadHoopFeed:true,canWriteHoopFeed:false,canUseLiveGameHub:true,canUseLiveGameChat:true,canSwitchBasketballSide:false,canUseFanGroups:false}};
const primarySession = '33333333-3333-4333-8333-333333333333';
const replacementSession = '44444444-4444-4444-8444-444444444444';
function token(revision, session_id = primarySession) {
 return 'fixture.' + Buffer.from(JSON.stringify({ session_id, revision })).toString('base64url') + '.signature';
}
test('native account projects only verified contract fields',()=>{
 const account=parseNativeAccount(input);
 assert.equal(account.tier,'pro');assert.equal(account.features.canWriteHoopFeed,false);
 assert.equal(JSON.stringify(account).includes('private@example.test'),false);
 assert.equal(account.user.accountType,'player');
});
test('league review discovery requires an explicit server writer grant and a verified paid player role',()=>{
 const withGrant={...input,entitlements:{...input.entitlements,canWriteReviews:true}};
 assert.equal(parseNativeAccount(withGrant).features.canWriteReviews,true);
 assert.notEqual(parseNativeAccount(input).features.canWriteReviews,true);
 assert.notEqual(parseNativeAccount({...withGrant,user:{...input.user,accountType:'fan'}}).features.canWriteReviews,true);
 assert.notEqual(parseNativeAccount({...withGrant,entitlements:{...withGrant.entitlements,tier:'free'}}).features.canWriteReviews,true);
 assert.notEqual(parseNativeAccount({...withGrant,entitlements:{...withGrant.entitlements,hasPaidMembership:false}}).features.canWriteReviews,true);
 assert.notEqual(parseNativeAccount({...withGrant,entitlements:{...withGrant.entitlements,canWriteReviews:'true'}}).features.canWriteReviews,true);
});
test('malformed permissions cannot grant native feature access',()=>{
 for(const value of [null,{}, {...input,user:{...input.user,id:'../other'}}, {...input,entitlements:{...input.entitlements,tier:'owner'}}, {...input,entitlements:{...input.entitlements,canReadHoopFeed:'true'}}]) assert.throws(()=>parseNativeAccount(value));
});
test('session token rotation for the same user does not invalidate account ownership',()=>{
 const owner='11111111-1111-4111-8111-111111111111';
 const beforeRefresh={access_token:'old-access-token',user:{id:owner}};
 const afterRefresh={access_token:'rotated-access-token',user:{id:owner}};
 assert.notEqual(beforeRefresh.access_token,afterRefresh.access_token);
 assert.equal(sessionBelongsToAccount(afterRefresh,owner),true);
 assert.equal(sessionBelongsToAccount({access_token:'other-token',user:{id:'22222222-2222-4222-8222-222222222222'}},owner),false);
 assert.equal(sessionBelongsToAccount(null,owner),false);
 assert.equal(sessionBelongsToAccount(undefined,owner),false);
});
test('native account fetch uses authenticated no-store request and fails closed',async()=>{
 let call;
 const account=await requestNativeAccount('https://sandbox.example','fixture-token',undefined,async(...args)=>{call=args;return Response.json(input);});
 assert.equal(call[0],'https://sandbox.example/api/mobile/bootstrap');
 assert.equal(call[1].headers.Authorization,'Bearer fixture-token');assert.equal(call[1].cache,'no-store');assert.equal(call[1].headers['Cache-Control'],'no-store');assert.equal(call[1].redirect,'error');
 assert.equal(account.features.canUseLiveGameHub,true);
 for(const status of [401,403,404,503]) await assert.rejects(requestNativeAccount('https://sandbox.example','fixture-token',undefined,async()=>new Response('{}',{status})));
});
test('known bootstrap failures expose safe actionable messages and correlation references',async()=>{
 const reference='11111111-1111-4111-8111-111111111111';
 const cases=[
  ['AUTH_INVALID','Please sign in again.',401],
  ['SESSION_EXPIRED','Sign in again.',401],
  ['ACCOUNT_PROFILE_MISSING','account setup is incomplete',409],
  ['ACCOUNT_ENTITLEMENTS_UNAVAILABLE','membership details',503],
  ['ACCOUNT_ROLE_UNAVAILABLE','permissions',503],
 ];
 for(const [code,phrase,status] of cases){
  await assert.rejects(
   requestNativeAccount('https://sandbox.example','fixture-token',undefined,async()=>Response.json({code,reference},{status})),
   error=>error instanceof NativeAccountEndpointError && error.code===code && error.reference===reference && error.message.includes(phrase)
  );
 }
});
test('unknown server errors use a safe fallback and never display raw payload details',async()=>{
 await assert.rejects(
  requestNativeAccount('https://sandbox.example','fixture-token',undefined,async()=>Response.json({code:'DB_PASSWORD=secret',reference:'not-a-reference',detail:'private'}, {status:503})),
  error=>error instanceof NativeAccountEndpointError && !error.message.includes('secret') && !error.message.includes('private')
 );
});
test('invalid API origin never receives a session token',async()=>{
 let calls=0;const fetcher=async()=>{calls++;return Response.json(input);};
 for(const origin of ['http://sandbox.example','https://user:pass@sandbox.example','https://sandbox.example/path','https://sandbox.example?x=1'])await assert.rejects(requestNativeAccount(origin,'fixture-token',undefined,fetcher));
 await assert.rejects(requestNativeAccount('https://sandbox.example','',undefined,fetcher));assert.equal(calls,0);
});
test('bootstrap rejects redirected responses, mismatched URL, malformed tokens and cancelled reads',async()=>{
 const origin='https://sandbox.example';
 for(const [url,redirected] of [['https://elsewhere.example/api/mobile/bootstrap',false],[origin+'/api/mobile/bootstrap',true]]){
   const response=Response.json(input);Object.defineProperties(response,{url:{value:url},redirected:{value:redirected}});
   await assert.rejects(requestNativeAccount(origin,'fixture-token',undefined,async()=>response),/could not be verified/);
 }
 for(const token of ['x'.repeat(8193),'bad token','bad\nheader']) await assert.rejects(requestNativeAccount(origin,token,undefined,async()=>{assert.fail('Invalid token must not be transmitted');}));
 const controller=new AbortController();
 await assert.rejects(requestNativeAccount(origin,'fixture-token',controller.signal,async()=>{controller.abort();return Response.json(input);}),/could not be verified/);
});
test("account bootstrap settles if fetch or JSON ignores abort", {timeout: 2000}, async () => {
 for (const stage of ["fetch", "json"]) {
  const ctrl = new AbortController();
  let entered, release, parsed = 0;
  const started = new Promise(resolve => {entered = resolve;});
  const stall = () => {entered();return new Promise(resolve => {release = resolve;});};
  const response = {ok:true,redirected:false,url:'https://sandbox.example/api/mobile/bootstrap',json:()=>{parsed++;return stage==="json"?stall():Promise.resolve(input);}};
  const fetcher = async () => stage==="fetch"?stall():response;
  const result = requestNativeAccount('https://sandbox.example','fixture-token',ctrl.signal,fetcher);
  await started;ctrl.abort();
  await assert.rejects(result, /could not be verified/);
  release(stage==="fetch"?response:input);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(parsed,stage==="fetch"?0:1);
 }
});

test('expired bootstrap refreshes the same Supabase user once and retries with the rotated token', async () => {
 const owner='11111111-1111-4111-8111-111111111111';
 const initial={access_token:token(1),user:{id:owner}};
 const refreshed={access_token:token(2),user:{id:owner}};
 let activeSession=initial, reads=0, refreshes=0, sentTokens=[];
 const controller=new AbortController();
 const account=await loadNativeAccountForSession(owner,controller.signal,
  async()=>({data:{session:++reads===1?initial:activeSession},error:null}),
  async()=>{refreshes++;activeSession=refreshed;return {data:{session:refreshed},error:null};},
  async token=>{sentTokens.push(token);if(sentTokens.length===1)throw new NativeAccountEndpointError('SESSION_EXPIRED');return parseNativeAccount(input);}
 );
 assert.deepEqual(sentTokens,[initial.access_token,refreshed.access_token]);
 assert.equal(refreshes,1);
 assert.equal(reads,3);
 assert.equal(account.user.id,owner);
});
test('expired bootstrap does not refresh or retry when the server reports another error', async () => {
 const owner='11111111-1111-4111-8111-111111111111';
 const session={access_token:'current-token',user:{id:owner}};
 let refreshes=0, requests=0;
 await assert.rejects(loadNativeAccountForSession(owner,new AbortController().signal,
  async()=>({data:{session},error:null}),
  async()=>{refreshes++;return {data:{session},error:null};},
  async()=>{requests++;throw new NativeAccountEndpointError('ACCOUNT_SERVICE_UNAVAILABLE');}
 ));
 assert.equal(refreshes,0);
 assert.equal(requests,1);
});
test('expired bootstrap rejects refresh for a different user and never sends that token', async () => {
 const owner='11111111-1111-4111-8111-111111111111';
 const other='22222222-2222-4222-8222-222222222222';
 const initial={access_token:'old-access-token',user:{id:owner}};
 let requests=0;
 await assert.rejects(loadNativeAccountForSession(owner,new AbortController().signal,
  async()=>({data:{session:initial},error:null}),
  async()=>({data:{session:{access_token:'other-user-token',user:{id:other}}},error:null}),
  async()=>{requests++;throw new NativeAccountEndpointError('SESSION_EXPIRED');}
 ),/sign-in session has expired/i);
 assert.equal(requests,1);
});
test('expired bootstrap does not retry when refresh returns the same token', async () => {
 const owner='11111111-1111-4111-8111-111111111111';
 const initial={access_token:'old-access-token',user:{id:owner}};
 let requests=0;
 await assert.rejects(loadNativeAccountForSession(owner,new AbortController().signal,
  async()=>({data:{session:initial},error:null}),
  async()=>({data:{session:initial},error:null}),
  async()=>{requests++;throw new NativeAccountEndpointError('SESSION_EXPIRED');}
 ),/sign-in session has expired/i);
 assert.equal(requests,1);
});
test('in-flight bootstrap rejects if the active Supabase user changes before completion', async () => {
 const owner='11111111-1111-4111-8111-111111111111';
 const other='22222222-2222-4222-8222-222222222222';
 const initial={access_token:'old-access-token',user:{id:owner}};
 let activeSession=initial, reads=0;
 const controller=new AbortController();
 await assert.rejects(loadNativeAccountForSession(owner,controller.signal,
  async()=>({data:{session:++reads===1?initial:activeSession},error:null}),
  async()=>({data:{session:initial},error:null}),
  async()=>{activeSession={access_token:'other-user-token',user:{id:other}};return parseNativeAccount(input);}
 ),/Account session changed/);
 assert.equal(reads,2);
});
test('in-flight bootstrap rejects a server account response for a different user', async () => {
 const owner='11111111-1111-4111-8111-111111111111';
 const initial={access_token:'old-access-token',user:{id:owner}};
 const controller=new AbortController();
 await assert.rejects(loadNativeAccountForSession(owner,controller.signal,
  async()=>({data:{session:initial},error:null}),
  async()=>({data:{session:initial},error:null}),
  async()=>parseNativeAccount({...input,user:{...input.user,id:'22222222-2222-4222-8222-222222222222'}})
 ),/Account session changed/);
});

test('invalid authentication responses never trigger a refresh retry', async () => {
 const owner='11111111-1111-4111-8111-111111111111';
 const session={access_token:'current-token',user:{id:owner}};
 let refreshes=0, requests=0;
 await assert.rejects(loadNativeAccountForSession(owner,new AbortController().signal,
  async()=>({data:{session},error:null}),
  async()=>{refreshes++;return {data:{session},error:null};},
  async()=>{requests++;throw new NativeAccountEndpointError('AUTH_INVALID');}
 ),/could not validate this sign-in session/i);
 assert.equal(refreshes,0);
 assert.equal(requests,1);
});
test('an unclassified HTTP 401 defaults to invalid authentication, not token expiry', async () => {
 await assert.rejects(
  requestNativeAccount('https://sandbox.example','fixture-token',undefined,async()=>new Response('{}',{status:401})),
  error=>error instanceof NativeAccountEndpointError && error.code==='AUTH_INVALID'
 );
});

test('diagnostics distinguish malformed JSON from invalid account fields without logging payloads', async () => {
  for (const [body, expectedStage] of [['{', 'response-json'], ['{}', 'response-contract']]) {
    const stages = [];
    await assert.rejects(requestNativeAccount('https://example.test', 'fixture-token', undefined,
      async () => new Response(body), stage => stages.push(stage)));
    assert.deepEqual(stages, [
      'request-config', 'transport', 'response-origin', 'endpoint-status', 'response-json',
      ...(expectedStage === 'response-contract' ? ['response-contract'] : []),
    ]);
  }
});

test('only a server-generated UUID shape reaches the correlation callback', async () => {
  const reference = '22111111-1111-4111-8111-111111111111';
  for (const offered of [reference, 'sample@example.invalid', 'Bearer private', '-'.repeat(36)]) {
    const recorded = [];
    await assert.rejects(requestNativeAccount('https://example.test', 'credential', undefined,
      async () => Response.json({ code: 'AUTH_INVALID', reference: offered, detail: 'sensitive' }, { status: 401 }),
      undefined, value => recorded.push(value)));
    assert.deepEqual(recorded, offered === reference ? [reference] : []);
  }
});

test('owner-readable support summary contains only allowlisted metadata', () => {
 const valid = {reference:'11111111-1111-4111-8111-111111111111',stage:'startup-security',securityPhase:'challenge',offline:false,timedOut:false,iosBuild:'23',updateId:'01a26358-5a35-7d79-ac4c-447f6cd2cf20',runtimeVersion:'c6c99b8039aaf3223f653d50d7f6df275e40db34',embedded:false,emergency:false};
 const summary=accountDiagnosticSummary(valid);
 for (const value of [valid.reference,valid.stage,valid.securityPhase,valid.iosBuild,valid.updateId,valid.runtimeVersion]) assert.ok(summary.includes(value));
 const sensitive='private@example.test Bearer secret-token';
 const contaminated=Object.fromEntries(Object.keys(valid).map(k=>[k,sensitive]));
 assert.ok(!accountDiagnosticSummary({...contaminated,token:sensitive,email:sensitive}).includes(sensitive));
 assert.ok(accountDiagnosticSummary(contaminated).includes('unknown'));
});

test('origin rejection reasons distinguish every predicate without exposing response URL', async () => {
 const origin='https://sandbox.example';
 const expected=origin+'/api/mobile/bootstrap';
 const cases=[
  [expected,true,'redirected'],
  ['not a URL',false,'invalid-url'],
  ['http://sandbox.example/api/mobile/bootstrap',false,'scheme-mismatch'],
  ['https://private:credential@sandbox.example/api/mobile/bootstrap',false,'credentials-present'],
  ['https://other.example/api/mobile/bootstrap',false,'host-mismatch'],
  ['https://sandbox.example:444/api/mobile/bootstrap',false,'port-mismatch'],
  [expected+'/',false,'path-mismatch'],
  [expected+'?secret=private',false,'query-mismatch'],
  [expected+'#private',false,'fragment-mismatch'],
  ['https://SANDBOX.example:443/api/mobile/bootstrap',false,'serialization-mismatch'],
 ];
 for(const [url,redirected,reason] of cases){
  const response=Response.json(input);
  Object.defineProperties(response,{url:{value:url},redirected:{value:redirected}});
  const reasons=[];
  await assert.rejects(requestNativeAccount(origin,'fixture-token',undefined,async()=>response,undefined,undefined,v=>reasons.push(v)),/could not be verified/);
  assert.deepEqual(reasons,[reason]);
 }
 // No previously accepted response is newly rejected.
 for(const url of ['',expected]){
  const response=Response.json(input);
  Object.defineProperty(response,'url',{value:url});
  const reasons=[];
  await requestNativeAccount(origin,'fixture-token',undefined,async()=>response,undefined,undefined,v=>reasons.push(v));
  assert.deepEqual(reasons,[]);
 }
});

test('support summary emits only allowlisted origin reasons, never raw URL metadata',()=>{
 const fixture={reference:'11111111-1111-4111-8111-111111111111',stage:'response-origin',securityPhase:'ready',offline:false,timedOut:false,iosBuild:'23',updateId:'01a263cb-a1c4-7062-a468-1da6571d60a4',runtimeVersion:'c6c99b8039aaf3223f653d50d7f6df275e40db34',embedded:false,emergency:false};
 for(const reason of ['cancelled','redirected','invalid-url','scheme-mismatch','credentials-present','host-mismatch','port-mismatch','path-mismatch','query-mismatch','fragment-mismatch','serialization-mismatch']){
  assert.ok(accountDiagnosticSummary({...fixture,originFailure:reason}).includes('Origin reason: '+reason));
 }
 const raw='https://private:credential@example.test/private?token=secret';
 const summary=accountDiagnosticSummary({...fixture,originFailure:raw,responseUrl:raw});
 assert.ok(summary.includes('Origin reason: unknown'));
 assert.ok(!summary.includes(raw));
 assert.ok(!accountDiagnosticSummary({...fixture,stage:'transport',originFailure:'host-mismatch'}).includes('Origin reason:'));
});

test('production bootstrap hook explicitly selects Expo fetch, retaining the fail-closed request',async()=>{
 const {readFile}=await import('node:fs/promises');
 const source=await readFile(new URL('../src/native/useNativeAccount.ts',import.meta.url),'utf8');
 assert.match(source,/import \{ fetch as accountFetch \} from "expo\/fetch"/);
 assert.match(source,/guardedAccountFetch:typeof accountFetch=runtime\.review\?async/);
 assert.match(source,/\}:accountFetch;/);
 assert.match(source,/reviewCohortHeaders\(context,token,accountFetch/);
 assert.match(source,/requestNativeAccount\(origin, token, controller\.signal, guardedAccountFetch, recordStage/);
 const canonical='https://sandbox.example/api/mobile/bootstrap';
 for(const [url,redirected,expected] of [[canonical,false,true],[canonical+'?unexpected=1',false,false],[canonical,true,false]]){
  const response=Response.json(input);Object.defineProperties(response,{url:{value:url},redirected:{value:redirected}});
  const pending=requestNativeAccount('https://sandbox.example','fixture-token',undefined,async()=>response);
  if(expected)assert.equal((await pending).user.id,input.user.id);else await assert.rejects(pending,/could not be verified/);
 }
});

test("expired bootstrap reuses SDK rotation and never refreshes a replacement owner", async () => {
 const owner=input.user.id;
 for (const change of ["rotation", "owner", "session"]) {
  const sent=[];
  const first={access_token:token(1),user:{id:owner}};
  const next={access_token:token(2,change==="session"?replacementSession:primarySession),user:{id:change==="owner"?"22222222-2222-4222-8222-222222222222":owner}};
  let active=first, refreshes=0;
  const result=loadNativeAccountForSession(owner,new AbortController().signal,
    async()=>({data:{session:active},error:null}),
    async()=>{refreshes++;throw Error("Unexpected refresh");},
    async token=>{sent.push(token);if(token===first.access_token){active=next;throw new NativeAccountEndpointError("SESSION_EXPIRED");}return parseNativeAccount(input);}
  );
  if(change==="rotation")await result;else await assert.rejects(result);
  assert.equal(refreshes,0);
  assert.deepEqual(sent,change==="rotation"?[first.access_token,next.access_token]:[first.access_token]);
 }
});
test("only a 401 expiry receipt can trigger refresh and a stuck error response can be cancelled", async () => {
 const origin="https://sandbox.example",controller=new AbortController();
 await assert.rejects(requestNativeAccount(origin,"token",controller.signal,async()=>Response.json({code:"SESSION_EXPIRED"},{status:503})),
  error=>error.code==="ACCOUNT_SERVICE_UNAVAILABLE");
 let started;
 const received=new Promise(resolve=>{started=resolve;});
 const check=requestNativeAccount(origin,"token",controller.signal,async()=>({
  ok:false,status:401,redirected:false,json:()=>{started();return new Promise(()=>{});}
 }));
 await received;
 controller.abort();
 await assert.rejects(check,/could not be verified/);
});

test("a completed bootstrap from a superseded same-owner session cannot populate the account", async () => {
 const owner = input.user.id;
 let active = { access_token: token(1), user: { id: owner } };
 await assert.rejects(loadNativeAccountForSession(owner, new AbortController().signal,
  async () => ({ data: { session: active }, error: null }),
  async () => assert.fail("Unexpected refresh"),
  async () => {
   active = { access_token: token(2, replacementSession), user: { id: owner } };
   return parseNativeAccount(input);
  }), /Account session changed/);
});
