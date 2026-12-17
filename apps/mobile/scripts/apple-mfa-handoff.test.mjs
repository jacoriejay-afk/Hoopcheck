import assert from "node:assert/strict";
import {test} from "node:test";
import {readFileSync} from "node:fs";
import {awaitAppleMfaHandoff} from "../src/native/appleMfaHandoff.ts";

const owner="00000000-0000-4000-8000-000000000001",sid="00000000-0000-4000-8000-000000000010";
const jwt=(aal,sessionId=sid)=>"a."+Buffer.from(JSON.stringify({sub:owner,session_id:sessionId,aal})).toString("base64url")+".b";
const snapshot=(token,required)=>({token,assurance:{owner,required,level:required?"aal1":"aal2",expiresAt:Date.now()+60_000,factors:[]},sessionId:sid});
const tick=()=>new Promise(resolve=>setTimeout(resolve,5));
test("Apple waits through the existing authenticator and only resumes from fresh same-session evidence",async()=>{
 const original=jwt("aal1"),finished=jwt("aal2");
 let notify,unsubscribed=0,returned=false,state=snapshot(original,true);
 const pending=awaitAppleMfaHandoff({owner,token:original,signal:new AbortController().signal,readVerified:async()=>state,
  subscribe:cb=>{notify=cb;return ()=>unsubscribed++;}});
 void pending.then(()=>{returned=true;});
 try{
  await tick();assert.equal(returned,false);
  notify(finished,owner);await tick();assert.equal(returned,false,"event isn't verification");
  state=snapshot(finished,false);notify(finished,owner);
  assert.equal((await pending).token,finished);
  assert.equal(unsubscribed,1);
 }finally{if(!returned)notify(null,null);}
});
test("same-user account replacement, explicit sign-out and unmount cancel the handoff",async()=>{
 for(const stop of ["replace","sign-out","abort"]){
  let notify,unsubscribed=0;
  const ctrl=new AbortController(),token=jwt("aal1");
  const pending=awaitAppleMfaHandoff({owner,token,signal:ctrl.signal,readVerified:async()=>snapshot(token,true),
   subscribe:cb=>{notify=cb;return ()=>unsubscribed++;}});
  if(stop==="replace")notify(jwt("aal2","00000000-0000-4000-8000-000000000099"),owner);
  if(stop==="sign-out")notify(null,null);
  if(stop==="abort")ctrl.abort();
  assert.equal(await pending,null);
  assert.equal(unsubscribed,1);
 }
});
test("Apple saves its authorization before accessing guarded profile data, with MFA and a same-session fence",()=>{
 const source=readFileSync(new URL("../components/AppleSignIn.ios.tsx",import.meta.url),"utf8");
 const store=source.indexOf("authorizationStored=stored.ok"),handoff=source.indexOf("const verified=await awaitAppleMfaHandoff");
 const profile=source.indexOf('supabase.from("profiles")');
 assert.ok(store>0&&handoff>store&&profile>handoff);
 assert.match(source,/if\(!authorizationStored\)throw Error\("Apple authorization was not confirmed."\)/);
 assert.match(source,/sameAuthSessionToken\(verified.token,finalSession.data.session.access_token\)/);
 assert.match(source,/readVerified:\(\)=>readStableMfaSession\(supabase,uid\)/);
 const ui=readFileSync(new URL("../components/MfaChallenge.tsx",import.meta.url),"utf8");
 assert.match(ui,/<SafeAreaProvider initialMetrics=\{initialWindowMetrics\}>/);
 assert.match(ui,/<StatusBar style=\{theme.dark\?"light":"dark"\}/);
});
