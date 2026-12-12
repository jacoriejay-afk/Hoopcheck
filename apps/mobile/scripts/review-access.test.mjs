import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readReviewAccess, sameReviewSession } from '../src/native/reviewAccess.ts';
const id = '12345678-1234-1234-1234-123456789abc';
const review = { id: 'review-1', title: 'Title', body: 'Member-only text', overall_rating: 4, created_at: '2026-11-18' };
test('review request retains exact target and uses bearer auth with no cache', async () => {
  let input;
  const result = await readReviewAccess('https://sandbox.example', 'test-token', id, undefined, async (...args) => { input = args; return Response.json({ canReadFull: true, canWrite: false, reviews: [{ ...review, author_id: 'private', email: 'private' }] }); });
  const url = new URL(input[0]);
  assert.equal(url.origin, 'https://sandbox.example');
  assert.equal(url.pathname, '/api/review-access');
  assert.equal(url.searchParams.get('entityType'), 'womens-team');
  assert.equal(url.searchParams.get('entityId'), id);
  assert.equal(input[1].headers.Authorization, 'Bearer test-token');
  assert.equal(input[1].cache, 'no-store');
  assert.equal(input[1].redirect, 'error');
  assert.deepEqual(result, { canReadFull: true, canWrite: false, reviews: [review] });
});
test('lack of full-read permission drops review content even if sent by the service', async () => {
  const result = await readReviewAccess('https://sandbox.example', 'test-token', id, undefined, async () => Response.json({ canReadFull: false, canWrite: false, reviews: [review] }));
  assert.deepEqual(result.reviews, []);
});
test('unverified, failed and malformed responses fail closed', async () => {
  for (const status of [401, 403, 500]) await assert.rejects(readReviewAccess('https://sandbox.example', 'test-token', id, undefined, async () => new Response('private error', { status })), /unavailable/);
  for (const payload of [null, {}, { canReadFull: 'true', canWrite: true }]) await assert.rejects(readReviewAccess('https://sandbox.example', 'test-token', id, undefined, async () => Response.json(payload)), /Invalid review response/);
});
test('invalid request cannot send a session token', async () => {
  let called = false;
  const request = async () => { called = true; throw new Error('Must not call'); };
  for (const origin of ['http://sandbox.example', 'https://user:pass@sandbox.example', 'https://sandbox.example/other', 'https://sandbox.example?token=secret']) await assert.rejects(readReviewAccess(origin, 'test-token', id, undefined, request));
  await assert.rejects(readReviewAccess('https://sandbox.example', '', id, undefined, request));
  await assert.rejects(readReviewAccess('https://sandbox.example', 'test-token', '../other', undefined, request));
  assert.equal(called, false);
});
test('malformed ratings and review bodies never reach the native view', async () => {
  const result = await readReviewAccess('https://sandbox.example', 'test-token', id, undefined, async () => Response.json({ canReadFull: true, canWrite: true, reviews: [review, { ...review, overall_rating: 999 }, { ...review, body: { private: true } }, null] }));
  assert.deepEqual(result.reviews, [review]);
});

test('coach reviews use exact coach target and remain gated by server membership', async () => {
  let seen;
  const result=await readReviewAccess('https://sandbox.example','fixture-token',id,undefined,async (url,init)=>{
    seen=new URL(url);assert.equal(init.headers.Authorization,'Bearer fixture-token');
    return Response.json({canReadFull:false,canWrite:false,reviews:[review]});
  },'coach');
  assert.equal(seen.searchParams.get('entityType'),'coach');
  assert.equal(seen.searchParams.get('entityId'),id);
  assert.deepEqual(result.reviews,[]);
  const allowed=await readReviewAccess('https://sandbox.example','fixture-token',id,undefined,async()=>Response.json({canReadFull:true,canWrite:true,reviews:[{...review,author_id:'private'}]}),'coach');
  assert.deepEqual(allowed.reviews,[review]);
  let called=false;
  await assert.rejects(readReviewAccess('https://sandbox.example','fixture-token',id,undefined,async()=>{called=true;},'invalid'));
  assert.equal(called,false);
});

test('member review reads reject same-user replaced tokens and missing sessions', () => {
 const original={user:{id:'player'},access_token:'first'};
 assert.equal(sameReviewSession(original,{...original}),true);
 for(const changed of [null,{...original,access_token:'second'},{...original,user:{id:'different'}}]) assert.equal(sameReviewSession(original,changed),false);
});
test('review transport rejects malformed tokens and cancelled reads',async()=>{
 let calls=0;
 const request=async()=>{calls++;return Response.json({canReadFull:true,canWrite:false,reviews:[review]});};
 for(const token of ['x'.repeat(8193),'two tokens']) await assert.rejects(readReviewAccess('https://sandbox.example',token,id,undefined,request));
 const stopped=new AbortController();stopped.abort();
 await assert.rejects(readReviewAccess('https://sandbox.example','fixture',id,stopped.signal,request));
 assert.equal(calls,0);
 const delayed=new AbortController();
 await assert.rejects(readReviewAccess('https://sandbox.example','fixture',id,delayed.signal,async()=>{delayed.abort();return Response.json({canReadFull:true,canWrite:false,reviews:[review]});}),/cancelled/);
});


test("member review read settles if fetch or JSON ignores abort", {timeout: 2000}, async () => {
 for (const stage of ["fetch", "json"]) {
  const ctrl = new AbortController();
  let entered, release, parsed = 0;
  const started = new Promise(resolve => {entered = resolve;});
  const stall = () => {entered();return new Promise(resolve => {release = resolve;});};
  const response = {ok:true,redirected:false,url:'',json:()=>{parsed++;return stage==="json"?stall():Promise.resolve({canReadFull:true,canWrite:false,reviews:[review]});}};
  const fetcher = async () => stage==="fetch"?stall():response;
  const result = readReviewAccess('https://sandbox.example','fixture-token',id,ctrl.signal,fetcher);
  await started;ctrl.abort();
  await assert.rejects(result, /cancelled/);
  release(stage==="fetch"?response:{canReadFull:true,canWrite:false,reviews:[review]});
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(parsed,stage==="fetch"?0:1);
 }
});

test('review access rejects redirected and mismatched response URLs before reading private content',async()=>{
 for(const response of [{redirected:true,url:''},{redirected:false,url:'https://elsewhere.example/api/review-access'}]) {
  await assert.rejects(readReviewAccess('https://sandbox.example','fixture-token',id,undefined,async()=>({ok:true,...response,json:()=>assert.fail('Unverified response parsed')})),/unavailable/);
 }
});

test('member review sessions tolerate same-session token rotation only', () => {
 const sid='55555555-5555-4555-8555-555555555555', otherSid='66666666-6666-4666-8666-666666666666';
 const jwt=(session_id,serial)=>'header.'+Buffer.from(JSON.stringify({session_id,serial})).toString('base64url')+'.fixture';
 const original={user:{id:'player'},access_token:jwt(sid,0)};
 assert.equal(sameReviewSession(original,{...original,access_token:jwt(sid,1)}),true);
 assert.equal(sameReviewSession(original,{...original,access_token:jwt(otherSid,1)}),false);
 assert.equal(sameReviewSession(original,{user:{id:'different'},access_token:jwt(sid,1)}),false);
 assert.equal(sameReviewSession({user:{id:'player'},access_token:'legacy-a'},{user:{id:'player'},access_token:'legacy-b'}),false);
});
