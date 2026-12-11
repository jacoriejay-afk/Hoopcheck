import assert from "node:assert/strict";
import {test} from "node:test";
import {readMfaState,readStableMfaSession} from "../../../lib/auth/mfa-core.ts";
import {checkSessionBoundVerification} from "../src/native/verificationSession.ts";
const owner="11111111-1111-4111-8111-111111111111", sid="22222222-2222-4222-8222-222222222222", replacement="33333333-3333-4333-8333-333333333333",factor="44444444-4444-4444-8444-444444444444";
const jwt=(session_id,serial=0,aal="aal2",sub=owner)=>"header."+Buffer.from(JSON.stringify({sub,session_id,serial,aal,exp:Math.floor(Date.now()/1000)+600})).toString("base64url")+".fixture";
function fixture(token=jwt(sid)) {
 let current=token, denied=false, hook;
 const verified=[];
 const client={auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:current}}}),getUser:async value=>{verified.push(value);const onRead=hook;hook=undefined;onRead?.();return {error:denied?Error("denied"):null,data:{user:{id:owner,factors:[{id:factor,factor_type:"totp",status:"verified"}]}}};},refreshSession:async()=>{throw Error("unexpected refresh");}}};
 return {client,verified,set:value=>{current=value;},deny:()=>{denied=true;},onRead:fn=>{hook=fn;}};
}
test("MFA refresh re-verifies the new token and returns its assurance",async()=>{
 const f=fixture(jwt(sid,0,"aal1"));const next=jwt(sid,1,"aal2");f.onRead(()=>f.set(next));
 const result=await readStableMfaSession(f.client,owner);
 assert.equal(result.token,next);assert.equal(result.assurance.required,false);assert.equal(f.verified.length,2);
});
test("same-owner new session, foreign subject and missing session ID cannot pass as rotation",async()=>{
 for(const next of [jwt(replacement,1),jwt(undefined,1),jwt(sid,1,"aal2",replacement)]){
  const f=fixture();f.onRead(()=>f.set(next));await assert.rejects(readMfaState(f.client,owner));
 }
});
test("legacy exact token still works; legacy token rotation remains rejected",async()=>{
 const f=fixture(jwt(undefined));assert.equal((await readMfaState(f.client,owner)).level,"aal2");
 f.onRead(()=>f.set(jwt(undefined,1)));await assert.rejects(readMfaState(f.client,owner),/account changed/);
});
test("identity status accepts verified same-session refresh, rejects replacement or MFA downgrade",async()=>{
 for(const [next,accept] of [[jwt(sid,1),true],[jwt(replacement,1),false],[jwt(sid,1,"aal1"),false],[jwt(undefined,1),false]]){
  const f=fixture(),signal=new AbortController().signal;
  const check=()=>{f.set(next);return Promise.resolve("verified");};
  const result=checkSessionBoundVerification(f.client,owner,signal,check);
  if(accept)assert.equal(await result,"verified");else await assert.rejects(result);
 }
});
test("identity status cannot call its endpoint on failed Auth or required MFA",async()=>{
 for(const mode of ["denied","aal1"]){const f=fixture(jwt(sid,0,mode==="aal1"?"aal1":"aal2"));if(mode==="denied")f.deny();let calls=0;await assert.rejects(checkSessionBoundVerification(f.client,owner,new AbortController().signal,async()=>{calls++;return "verified";}));assert.equal(calls,0);}
});
test("cancellation settles an ignored status request without accepting its late result",async()=>{
 const f=fixture(),controller=new AbortController();let enter,release;const entered=new Promise(r=>enter=r);
 const result=checkSessionBoundVerification(f.client,owner,controller.signal,()=>{enter();return new Promise(r=>release=r);});
 await entered;controller.abort();await assert.rejects(result,/canceled/);release("verified");
});

test("status read retries a rotated token once within the verified session",async()=>{
 const f=fixture(),next=jwt(sid,1),tokens=[];
 const value=await checkSessionBoundVerification(f.client,owner,new AbortController().signal,async token=>{
  tokens.push(token);
  if(tokens.length===1){f.set(next);throw Error("expired");}
  return "current";
 });
 assert.equal(value,"current");assert.equal(tokens.length,2);assert.equal(tokens[1],next);
});
