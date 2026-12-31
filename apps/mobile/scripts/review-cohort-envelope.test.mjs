import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createAppleReviewContext, readReviewCohortEnvelope, readReviewSession, REVIEW_SUPABASE_ORIGIN } from '../../../lib/auth/apple-review-context.ts';
import { issueVerifiedReviewCohort, verifyReviewCohort } from '../../../lib/server/apple/review-cohort-proof.ts';
import { reviewCohortHeaders } from '../src/native/reviewCohortClient.ts';
import {createPinnedFixtureLatch} from './review-runtime-pinned-fixture.mjs';
import { createReviewSupabaseFetch } from '../src/lib/reviewSupabaseFetch.ts';

// These are disconnected fixtures. The real signer is exercised against a
// synthetic key/session; no Supabase, Apple, network, or actual credential.
const api='https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app';
const context=createAppleReviewContext({enabled:true,database:REVIEW_SUPABASE_ORIGIN,api,approvedApi:api});
const owner='11111111-1111-4111-8111-111111111111';
const sessionId='22222222-2222-4222-8222-222222222222';
const other='33333333-3333-4333-8333-333333333333';
const generation='fixture-generation-001';
const now=Date.now();
const claims={iss:context.issuer,sub:owner,session_id:sessionId,aud:'authenticated',role:'authenticated',is_anonymous:false,aal:'aal1',iat:Math.floor(now/1000)-2,exp:Math.floor(now/1000)+900};
const token=(extra={})=>'head.'+Buffer.from(JSON.stringify({...claims,...extra})).toString('base64url')+'.fixture';
const session=readReviewSession(context,token(),now);
const cohort={context,owner,generation,expiresAt:now+600000,key:Buffer.alloc(32,7)};
const real=issueVerifiedReviewCohort(cohort,session,now);
const [realPayload,realMac]=real.split('.');
const fields=[1,context.issuer,context.api,owner,sessionId,generation,now+120000];
const fixture=(values=fields,mac=realMac)=>Buffer.from(JSON.stringify(values)).toString('base64url')+'.'+mac;
const changed=(index,value)=>fields.map((field,i)=>i===index?value:field);
test('actual signer envelope matches native check; server separately authenticates HMAC',()=>{
  const accepted=readReviewCohortEnvelope(context,session,real,now);
  assert.deepEqual(accepted,verifyReviewCohort(cohort,session,real,now));
  assert.ok(Object.isFrozen(accepted));
  const tamperedMac=Buffer.from(realMac,'base64url');tamperedMac[0]^=1;
  const tampered=realPayload+'.'+tamperedMac.toString('base64url');
  // Routing/continuity is explicitly not signature verification.
  assert.deepEqual(readReviewCohortEnvelope(context,session,tampered,now),accepted);
  assert.throws(()=>verifyReviewCohort(cohort,session,tampered,now));
});
test('wrong issuer, API, owner, session, generation, version, or expiry deny',()=>{
  for(const v of [changed(0,2),changed(1,'https://foreign.supabase.co/auth/v1'),
    changed(2,'https://hoopcheck.online'),changed(3,other),changed(4,other),changed(5,'short'),
    changed(5,'bad generation value'),changed(6,now),changed(6,now-1),changed(6,session.expiresAt+1),
    changed(6,now+360001),changed(6,String(now+120000)),changed(6,now+0.5),fields.slice(0,6),[...fields,'extra']])
    assert.throws(()=>readReviewCohortEnvelope(context,session,fixture(v),now));
  assert.doesNotThrow(()=>readReviewCohortEnvelope(context,session,fixture(changed(6,now+360000)),now));
  assert.throws(()=>readReviewCohortEnvelope(context,{...session,expiresAt:now},real,now));
});
test('noncanonical JSON, encoding, MAC and malformed proof deny',()=>{
  const noncanonicalJson=Buffer.from(JSON.stringify(fields,null,1)).toString('base64url');
  const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const last=alphabet.indexOf(realMac.at(-1));
  const noncanonicalMac=realMac.slice(0,-1)+alphabet[last+1];
  assert.deepEqual(Buffer.from(noncanonicalMac,'base64url'),Buffer.from(realMac,'base64url'));
  for(const bad of [null,'fixture.'+realMac,real+'.extra',realPayload+'=.'+realMac,
    noncanonicalJson+'.'+realMac,realPayload+'.'+noncanonicalMac,realPayload+'.'+'a'.repeat(42),'x'.repeat(2100)])
    assert.throws(()=>readReviewCohortEnvelope(context,session,bad,now));
});
test('OAuth client_id presence is rejected at the shared signed-session boundary',()=>{
  for(const value of [null,false,0,'','oauth-fixture',{},[]])assert.throws(()=>readReviewSession(context,token({client_id:value}),now));
  assert.equal(readReviewSession(context,token(),now).owner,owner);
});
test('actual native cohort request refuses wrong embedded scope even with matching outer metadata',async()=>{
  let calls=0,proof=real,resultOwner=owner,resultSession=sessionId,redirected=false;
  const request=async(url,init)=>{
    calls++;
    assert.equal(url,api+'/api/mobile/review/cohort');
    assert.equal(init.headers.Authorization,'Bearer '+token());
    assert.equal(init.redirect,'error');assert.equal(init.credentials,'omit');assert.equal(init.cache,'no-store');
    return {ok:true,status:200,url,redirected,json:async()=>({owner:resultOwner,session:resultSession,proof})};
  };
  assert.deepEqual(await reviewCohortHeaders(context,token(),request),{'x-hoopcheck-review-cohort':real});
  for(const v of [changed(1,'https://foreign.supabase.co/auth/v1'),changed(2,'https://other.example.test'),changed(3,other),changed(4,other),changed(6,now-1)]){
    proof=fixture(v);
    await assert.rejects(reviewCohortHeaders(context,token(),request));
  }
  proof=real;resultOwner=other;await assert.rejects(reviewCohortHeaders(context,token(),request));
  resultOwner=owner;resultSession=other;await assert.rejects(reviewCohortHeaders(context,token(),request));
  resultSession=sessionId;redirected=true;await assert.rejects(reviewCohortHeaders(context,token(),request));
  const before=calls;
  await assert.rejects(reviewCohortHeaders(context,token({client_id:null}),request));
  const aborted=new AbortController();aborted.abort();
  await assert.rejects(reviewCohortHeaders(context,token(),request,aborted.signal));
  assert.equal(calls,before);
});
test('actual shared Supabase transport denies OAuth token before any isolated request',async()=>{
  const key='sb_publishable_disconnected_fixture';
  const runtime=createPinnedFixtureLatch({}, {database:context.database,api,approvedApi:api,publishableKey:key,approvedPublishableKey:key}).selectReviewBeforeImport();
  let calls=0;
  const fetcher=createReviewSupabaseFetch(runtime,async(url)=>{calls++;return {url,redirected:false,ok:true,status:200};});
  const endpoint=context.database+'/auth/v1/user';
  for(const client_id of [null,'oauth-fixture',false])
    await assert.rejects(fetcher(endpoint,{headers:{apikey:key,Authorization:'Bearer '+token({client_id})}}));
  assert.equal(calls,0);
  await fetcher(endpoint,{headers:{apikey:key,Authorization:'Bearer '+token()}});
  assert.equal(calls,1);
});
