import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assuranceForVerifiedUser, readMfaState, verifyTotp, enrollTotp, cancelTotpEnrollment, removeTotp, revokeOtherSessions, sameAuthSessionToken } from '../../../lib/auth/mfa-core.ts';
const owner='11111111-1111-4111-8111-111111111111',other='22222222-2222-4222-8222-222222222222',factor='33333333-3333-4333-8333-333333333333',backup='44444444-4444-4444-8444-444444444444';
const jwt=(sub=owner,aal='aal1',exp=Math.floor(Date.now()/1000)+3600)=>Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub,aal,exp})).toString('base64url')+'.fixture';
const verified=id=>({id,factor_type:'totp',status:'verified',friendly_name:'Authenticator'});
function fixture(initial=[verified(factor)]){
 let factors=initial,level='aal1',capturedSessionToken=null;const calls=[];
 // A mock getSession returns the same issued JWT until the fixture changes assurance.
 const issuedExpiry=Math.floor(Date.now()/1000)+3600;
 const user=()=>({id:owner,factors,user_metadata:{aal:'aal2',factors:[]}});
 const client={auth:{getSession:async()=>{capturedSessionToken=jwt(owner,level,issuedExpiry);return {data:{session:{user:user(),access_token:capturedSessionToken}}};},getUser:async token=>{assert.equal(token,capturedSessionToken);calls.push('verified-user');return {data:{user:user()},error:null};},refreshSession:async()=>{calls.push('refresh');level=factors.some(f=>f.status==='verified')?'aal2':'aal1';return {data:{user:user()},error:null};},mfa:{
  challengeAndVerify:async({factorId,code})=>{calls.push('verify');if(code!=='123456')return {error:Error('invalid code')};factors=factors.map(f=>f.id===factorId?{...f,status:'verified'}:f);level='aal2';return {data:{user:user()},error:null};},
  enroll:async()=>{calls.push('enroll');factors=[...factors,{...verified(backup),status:'unverified'}];return {data:{id:backup,type:'totp',totp:{secret:'JBSWY3DPEHPK3PXP',qr_code:'data:image/svg+xml;utf-8,<svg></svg>'}},error:null};},
  unenroll:async({factorId})=>{calls.push('remove:'+factorId);factors=factors.filter(f=>f.id!==factorId);return {error:null};},
 }}};
 client.auth[Symbol.for('hoopcheck.owned-mfa')]=async(expected,name,args)=>{assert.equal(expected,owner);return client.auth.mfa[name](...args);};
 return {client,calls,user,setLevel:value=>{level=value;},factors:()=>factors};
}
test('only verified factors and verified-token assurance determine challenge; metadata cannot bypass it',()=>{
 assert.equal(assuranceForVerifiedUser(jwt(),{id:owner,factors:[verified(factor)],user_metadata:{aal:'aal2'}}).required,true);
 assert.equal(assuranceForVerifiedUser(jwt(owner,'aal2'),{id:owner,factors:[verified(factor)]}).required,false);
 assert.equal(assuranceForVerifiedUser(jwt(),{id:owner,factors:[{...verified(factor),status:'unverified'}]}).required,false);
 for(const token of [jwt(other),jwt(owner,'invented'),jwt(owner,'aal2',1),'invalid'])assert.throws(()=>assuranceForVerifiedUser(token,{id:owner,factors:[]}));
});
test('state reads verify the captured token and reject changed identity',async()=>{
 const f=fixture();assert.equal((await readMfaState(f.client,owner)).required,true);assert.deepEqual(f.calls,['verified-user']);await assert.rejects(readMfaState(f.client,other),/account changed/);
 f.client.auth.getUser=async()=>({data:{user:{id:other}},error:null});await assert.rejects(readMfaState(f.client,owner),/verified/);
});
test('invalid or foreign codes/factors never verify, and failed verification stays at aal1',async()=>{
 const f=fixture();await assert.rejects(verifyTotp(f.client,owner,factor,'12'));await assert.rejects(verifyTotp(f.client,owner,backup,'123456'),/registered/);assert.equal(f.calls.includes('verify'),false);
 await assert.rejects(verifyTotp(f.client,owner,factor,'000000'),/not accepted/);assert.equal((await readMfaState(f.client,owner)).required,true);
 assert.equal((await verifyTotp(f.client,owner,factor,'123456')).level,'aal2');
});
test('existing factor must be verified before adding a backup; incomplete setup may be cancelled',async()=>{
 const f=fixture();await assert.rejects(enrollTotp(f.client,owner,'Backup'),/existing authenticator/);assert.equal(f.calls.includes('enroll'),false);
 f.setLevel('aal2');const pending=await enrollTotp(f.client,owner,'Backup');assert.equal(pending.id,backup);assert.equal(f.factors().find(item=>item.id===backup).status,'unverified');
 await assert.rejects(cancelTotpEnrollment(f.client,owner,factor),/incomplete/);await cancelTotpEnrollment(f.client,owner,backup);assert.equal(f.factors().some(item=>item.id===backup),false);
});
test('last-factor removal requires explicit disable confirmation and a fresh accepted code',async()=>{
 const f=fixture();f.setLevel('aal2');await assert.rejects(removeTotp(f.client,owner,factor,factor,'123456',false),/Confirm/);assert.equal(f.calls.some(call=>call.startsWith('remove:')),false);
 await assert.rejects(removeTotp(f.client,owner,factor,factor,'000000',true),/not accepted/);assert.equal(f.factors().length,1);
 const result=await removeTotp(f.client,owner,factor,factor,'123456',true);assert.equal(result.factors.length,0);assert.equal(result.level,'aal1');assert.ok(f.calls.includes('refresh'));
});
test('a verified backup can remove a lost primary without disabling protection',async()=>{
 const f=fixture([verified(factor),verified(backup)]);const result=await removeTotp(f.client,owner,factor,backup,'123456',false);assert.equal(result.required,false);assert.deepEqual(result.factors.map(f=>f.id),[backup]);assert.equal(result.level,'aal2');
});

test('removing the last supported TOTP cannot strand an unsupported remaining factor',async()=>{
 const f=fixture([verified(factor),{...verified(backup),factor_type:'phone'}]);f.setLevel('aal2');await assert.rejects(removeTotp(f.client,owner,factor,factor,'123456',true),/supported backup/);assert.equal(f.calls.some(call=>call.startsWith('remove:')),false);
});

test('MFA verification rejects same-owner token replacement and cross-owner switch during Auth lookup',async()=>{
 for(const replacement of [jwt(owner,'aal2'),jwt(other)]){
   const initial=jwt(owner,'aal1');let token=initial;
   const client={auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:token}}}),getUser:async value=>{assert.equal(value,initial);token=replacement;return {data:{user:{id:owner,factors:[verified(factor)]}}};}}};
   await assert.rejects(readMfaState(client,owner),/account changed/);
 }
});

const jwtS=(sub,sid,aal='aal1',exp=Math.floor(Date.now()/1000)+3600)=>Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub,aal,exp,session_id:sid})).toString('base64url')+'.fixture';
const SID='55555555-5555-4555-8555-555555555555',SID2='66666666-6666-4666-8666-666666666666';
function rotatingClient(secondToken,{failFirstUser=false}={}){
  const first=jwtS(owner,SID,'aal1',Math.floor(Date.now()/1000)+600);let reads=0;const seen=[];
  const client={auth:{
    getSession:async()=>{reads++;return {data:{session:{user:{id:owner},access_token:reads===1?first:secondToken}}};},
    getUser:async token=>{seen.push(token);if(failFirstUser&&token===first)return {data:{user:null},error:Error('expired')};return {data:{user:{id:owner,factors:[]}},error:null};}
  }};
  return {client,first,seen};
}
test('same-session token rotation during the Auth lookup is accepted and assurance runs on the current token',async()=>{
  const expectedExpiry=Math.floor(Date.now()/1000)+7200;
  const rotated=jwtS(owner,SID,'aal1',expectedExpiry);
  const {client,first,seen}=rotatingClient(rotated);
  const state=await readMfaState(client,owner);
  assert.equal(state.owner,owner);assert.equal(state.required,false);
  assert.equal(state.expiresAt,expectedExpiry*1000);
  assert.deepEqual(seen,[first,rotated]);
});
test('rotation to a different auth session is still rejected as an account change',async()=>{
  const foreign=jwtS(owner,SID2);
  const {client}=rotatingClient(foreign);
  await assert.rejects(readMfaState(client,owner),/account changed/);
});
test('an expired presented token falls back to the same session rotated token',async()=>{
  const rotated=jwtS(owner,SID,'aal1',Math.floor(Date.now()/1000)+7200);
  const {client,first,seen}=rotatingClient(rotated,{failFirstUser:true});
  const state=await readMfaState(client,owner);
  assert.equal(state.owner,owner);assert.deepEqual(seen,[first,rotated]);
});
test('revokeOtherSessions sends the rotated same-session token, not the stale one',async()=>{
  const rotated=jwtS(owner,SID,'aal1',Math.floor(Date.now()/1000)+7200);
  const {client,first}=rotatingClient(rotated);
  let sent=null;
  const request=async(url,init)=>{sent={url,auth:init.headers.Authorization};return {ok:true};};
  await revokeOtherSessions(client,owner,'https://project.example','publishable-fixture',request);
  assert.equal(sent.auth,'Bearer '+rotated);assert.notEqual(sent.auth,'Bearer '+first);
  assert.match(sent.url,/\/auth\/v1\/logout\?scope=others/);
});

test('continuity helper keeps exact-token behavior and rejects unknown or different session IDs',()=>{
  const first=jwtS(owner,SID,'aal1',6000), rotated=jwtS(owner,SID,'aal2',7000);
  assert.equal(sameAuthSessionToken(first,rotated),true);
  assert.equal(sameAuthSessionToken(first,jwtS(owner,SID2,'aal2',7000)),false);
  const legacy=jwt(owner,'aal1',6000);
  assert.equal(sameAuthSessionToken(legacy,legacy),true);
  assert.equal(sameAuthSessionToken(legacy,jwt(owner,'aal1',7000)),false);
});
test('failed presented token cannot recover via a different session',async()=>{
  const {client}=rotatingClient(jwtS(owner,SID2),{failFirstUser:true});
  await assert.rejects(readMfaState(client,owner),/verified/);
});
test('revoking other sessions refuses changed session or inadequate rotated assurance',async()=>{
  for(const replacement of [jwtS(owner,SID2,'aal2'),jwtS(owner,SID,'aal1',Math.floor(Date.now()/1000)+7200)]){
    const {client,first}=rotatingClient(replacement);
    client.auth.getUser=async token=>({data:{user:{id:owner,factors:token===first?[]:[verified(factor)]}},error:null});
    let dispatched=false;
    await assert.rejects(revokeOtherSessions(client,owner,'https://project.example','publishable-fixture',async()=>{dispatched=true;return {ok:true};}),/account changed|Verify your authenticator/);
    assert.equal(dispatched,false);
  }
});
