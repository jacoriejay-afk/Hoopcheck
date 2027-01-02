// Protected GitHub environment only. No dispatch, deployment or spending.
import { createClient } from "../provider/node_modules/@supabase/supabase-js/dist/index.mjs";
import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { createSignedFixture } from "./transport.mjs";

const project="oibsppyngtbfaitlxlvl", origin=`https://${project}.supabase.co`;
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const number=/^[1-9][0-9]{0,19}$/;
const fail=()=>{throw new Error("Protected fixture operation held");};
const proof=x=>{if(!x)fail();};
const decode=token=>{try{const p=token.split(".");proof(p.length===3);return JSON.parse(Buffer.from(p[1],"base64url"));}catch{fail();}};
export function totp(secret,now=Date.now()) {
  const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let bits=0,value=0,bytes=[];
  for(const c of secret.toUpperCase().replace(/=+$/,"")) {
    const n=alphabet.indexOf(c);proof(n>=0);value=(value<<5)|n;bits+=5;
    if(bits>=8){bits-=8;bytes.push((value>>>bits)&255);}
  }
  proof(bytes.length>=10);
  const counter=Buffer.alloc(8);counter.writeBigUInt64BE(BigInt(Math.floor(now/30000)));
  const h=createHmac("sha1",Buffer.from(bytes)).update(counter).digest(), offset=h[19]&15;
  return String((h.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,"0");
}
function clients() {
  const key=process.env.HC_EXISTING_TEST_SERVICE_ROLE_KEY, claims=decode(key);
  proof(claims.role==="service_role" && claims.ref===project);
  const scopedFetch=(input,init={})=>{
    const url=new URL(typeof input==="string"||input instanceof URL?input:input.url);
    proof(url.origin===origin);
    const timeout=AbortSignal.timeout(15000);
    return fetch(input,{...init,redirect:"error",cache:"no-store",
      signal:init.signal?AbortSignal.any([init.signal,timeout]):timeout});
  };
  const options={global:{fetch:scopedFetch},auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}};
  return {admin:createClient(origin,key,options),user:createClient(origin,key,options),key};
}
function context() {
  const e=process.env;
  proof(e.GITHUB_ACTIONS==="true" && e.GITHUB_REPOSITORY==="jacoriejay-afk/Hoopcheck" &&
    e.GITHUB_REF==="refs/heads/main" && e.GITHUB_EVENT_NAME==="workflow_dispatch" &&
    e.GITHUB_RUN_ATTEMPT==="1" && number.test(e.GITHUB_RUN_ID) && /^[a-f0-9]{40}$/.test(e.GITHUB_SHA) &&
    uuid.test(e.HC_RUN_ID) && uuid.test(e.HC_FENCE) && e.HC_RUN_ID!==e.HC_FENCE &&
    number.test(e.HC_QUAL_GITHUB_RUN) && ["provision","recovery"].includes(e.HC_MODE));
  return {run:e.HC_RUN_ID,fence:e.HC_FENCE,revision:e.GITHUB_SHA,githubRun:e.HC_QUAL_GITHUB_RUN,
    coordinator:e.GITHUB_RUN_ID,mode:e.HC_MODE};
}
async function main() {
  const r=context(),{admin,user,key}=clients();
  const control=async(action,{uid=null,role=null,profile=false,binding=null}={})=>{
    const {data,error}=await admin.rpc("hc_private_fixture_operator",{
      action,p_run:r.run,p_fence:r.fence,p_revision:r.revision,p_github:r.githubRun,
      p_coordinator:r.coordinator,p_mode:r.mode,p_uid:uid,p_role:role,p_profile:profile,p_binding:binding});
    proof(!error && data && typeof data==="object");return data;
  };
  const retire=async()=>{
    let state=await control("status");
    if(state.state==="reserved") {
      await control("discover");state=await control("status");
      if(state.fixturePhase && state.fixturePhase!=="retired") {
        const {binding}=await control("binding");
        proof(binding?.run===r.run && binding?.fence===r.fence);
        const cleanup=await control("cleanup-state");
        proof(!cleanup.held);
        await createSignedFixture({binding,projectOrigin:origin,serviceKey:key}).rollback(
          cleanup.aborting ? async()=>proof((await control("abort-finish")).aborted===true) : null);
      }
      await control("arm-retirement");state=await control("status");
    }
    if(state.state==="retired")return;
    proof(state.state==="retiring");
    for(const role of ["owner","peer"]) {
      if(!state[role+"Present"])continue;
      proof(uuid.test(state[role]));
      const result=await admin.auth.admin.deleteUser(state[role],false);
      proof(!result.error);
    }
    proof((await control("finish")).retired===true);
  };
  proof((await control("start")).started===true);
  if(r.mode==="recovery"){await retire();return;}
  let uncertain=false;
  try {
    let owner,password;
    for(const role of ["owner","peer"]) {
      const email=(role==="owner"?"hc-private-media-":"hc-private-media-peer-")+r.run+"@example.test";
      const pw=randomBytes(32).toString("base64url");
      uncertain=true;
      const created=await admin.auth.admin.createUser({email,password:pw,email_confirm:true,
        app_metadata:{hc_fixture_run:r.run,hc_fixture_fence:r.fence,hc_fixture_role:role}});
      proof(!created.error && uuid.test(created.data.user?.id));
      const uid=created.data.user.id;uncertain=false;
      await control("adopt",{uid,role,profile:true});
      if(role==="owner"){owner=uid;password=pw;}
    }
    const sign=await user.auth.signInWithPassword({email:`hc-private-media-${r.run}@example.test`,password});
    proof(!sign.error && sign.data.user?.id===owner && sign.data.session);password=null;
    const enrolled=await user.auth.mfa.enroll({factorType:"totp",friendlyName:"HoopCheck synthetic fixture"});
    proof(!enrolled.error && uuid.test(enrolled.data?.id) && typeof enrolled.data.totp?.secret==="string");
    const verified=await user.auth.mfa.challengeAndVerify({factorId:enrolled.data.id,code:totp(enrolled.data.totp.secret)});
    proof(!verified.error);
    const session=await user.auth.getSession();proof(!session.error && session.data.session?.access_token);
    const accessToken=session.data.session.access_token, claims=decode(accessToken);
    proof(claims.iss===origin+"/auth/v1" && claims.sub===owner && claims.aal==="aal2" && uuid.test(claims.session_id));
    const state=await control("status");proof(state.owner===owner && state.peer && state.ownerPresent && state.peerPresent);
    const binding={run:r.run,fence:r.fence,revision:r.revision,githubRun:r.githubRun,owner,peer:state.peer,
      session:claims.session_id,conversation:randomUUID(),dmMessage:randomUUID(),dmLink:randomUUID(),
      dmOrphan:randomUUID(),group:randomUUID(),groupMessage:randomUUID(),groupLink:randomUUID(),
      groupOrphan:randomUUID(),scope:"private-media-four-v1"};
    const {signature}=await control("prepare",{binding});proof(/^[a-f0-9]{64}$/.test(signature));
    const fixture=createSignedFixture({binding,signature,projectOrigin:origin,serviceKey:key,publicKey:key,accessToken});
    await fixture.run(async()=>{
      // The separately approved #2071 first-attempt workflow is never dispatched here.
      // A protected operator prepares and drains its exact permit after this seal.
      process.stdout.write("Synthetic fixture sealed. Awaiting separately approved cleanup.\n");
      const until=Date.now()+8*60*1000;
      while(Date.now()<until) {
        if((await control("qualification")).complete===true)return;
        await new Promise(done=>setTimeout(done,5000));
      }
      fail();
    });
    await retire();
    process.stdout.write("Protected cleanup proof verified and synthetic fixture retired.\n");
  } catch {
    // Ambiguous Auth creation or an open cleanup permit requires a separately
    // approved recovery coordinator after the original run has stopped.
    if(!uncertain)try{await retire();}catch{}
    fail();
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href) {
  try{await main();}catch{
    process.stderr.write("Protected operation held. Preserve the journal for approved recovery.\n");
    process.exitCode=1;
  }
}
