import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
// The production prebuild runs on Node 20, which cannot import raw TypeScript.
const hostedSource = readFileSync(new URL("../lib/auth/stripe-hosted-identity.ts", import.meta.url), "utf8");
const hostedJs = ts.transpileModule(hostedSource, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const hostedModule = {exports:{}};
new Function("module","exports",hostedJs)(hostedModule,hostedModule.exports);
const {stripeHostedIdentityUrl} = hostedModule.exports;

const source = readFileSync(new URL("../app/api/verification/identity/route.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;

async function fixture({pointer="vs_new",role="player",providerOwner="fixture-owner",providerLive=false,providerSelfie=true,providerType="document",updateError=null,hasSession=true,authenticated=true,providerConfigured=true}={}) {
  const owner="fixture-owner", sessionId="vs_old", writes=[];
  const state={pointer,role};
  const profile={account_type:"player",stripe_identity_verification_session_id:hasSession?sessionId:null};
  const caller={auth:{getUser:async token=>{assert.equal(token,"fixture-token");return {data:{user:authenticated?{id:owner}:null},error:authenticated?null:new Error("Invalid bearer")};}},from(){ throw Error("Bearer client cannot read the private Stripe session pointer"); }};
  const admin={from(table){
    assert.equal(authenticated,true,"Verify the bearer before using the privileged client");
    const conditions={};let operation,patch,columns;
    return {select(value){columns=value;return this;},eq(key,value){conditions[key]=value;return this;},update(value){operation="update";patch=value;return this;},
      async maybeSingle(){
        if(table==="identity_verification_sessions"&&!operation){assert.equal(conditions.stripe_session_id,sessionId);return {data:{user_id:owner},error:null};}
        assert.equal(table,"profiles");
        if(!operation){assert.equal(columns,"account_type,stripe_identity_verification_session_id");assert.deepEqual(conditions,{id:owner});return {data:profile,error:null};}
        assert.equal(operation,"update");
        assert.deepEqual(conditions,{id:owner,account_type:"player",stripe_identity_verification_session_id:sessionId});
        if(updateError)return {data:null,error:updateError};
        if(state.pointer!==conditions.stripe_identity_verification_session_id||state.role!==conditions.account_type)return {data:null,error:null};
        writes.push({table,patch});return {data:{id:owner},error:null};
      },
      then(resolve,reject){return Promise.resolve().then(()=>{assert.equal(table,"identity_verification_sessions");assert.deepEqual(conditions,{stripe_session_id:sessionId,user_id:owner});writes.push({table,patch});return {error:null};}).then(resolve,reject);}
    };
  }};
  class Stripe {identity={verificationSessions:{retrieve:async id=>{assert.equal(id,sessionId);return {id:sessionId,livemode:providerLive,type:providerType,options:{document:{require_matching_selfie:providerSelfie}},status:"verified",client_reference_id:providerOwner,metadata:{user_id:providerOwner,hoopcheck_role:"player"}};}}};}
  const routeModule={exports:{}};
  const requireMock=name=>{
    if(name==="next/server")return {NextResponse:{json:(body,init)=>Response.json(body,init)}};
    if(name==="stripe")return Stripe;
    if(name==="@supabase/supabase-js")return {createClient:(_url,key)=>key==="fixture-admin"?admin:caller};
    if(name.endsWith("/membership-tier"))return {getHoopCheckEntitlements(){throw Error("Unexpected purchase lookup");}};
    if(name.endsWith("/media-session"))return {native2MediaSessionAllowed:async()=>false};
    if(name.endsWith("/stripe-hosted-identity"))return {stripeHostedIdentityUrl};
    throw Error("Unexpected import "+name);
  };
  const env={STRIPE_SECRET_KEY:providerConfigured?"sk_test_fixture":undefined,VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-admin"};
  new Function("require","module","exports","process",js)(requireMock,routeModule,routeModule.exports,{env});
  const response=await routeModule.exports.GET(new Request("https://fixture.invalid/api/verification/identity",{headers:{Authorization:"Bearer fixture-token"}}));
  return {status:response.status,body:await response.json(),writes,cache:response.headers.get("cache-control")};
}
test("replaced provider pointer and changed account role prevent stale profile and registry writes",async()=>{
  for(const options of [{pointer:"vs_new"},{pointer:"vs_old",role:"coach"}]){
    const result=await fixture(options);
    assert.equal(result.status,409);assert.equal(result.cache,"no-store");assert.deepEqual(result.writes,[]);
  }
});
test("matching profile pointer still synchronizes verified status",async()=>{
  const result=await fixture({pointer:"vs_old"});
  assert.equal(result.status,200);assert.deepEqual(result.body,{status:"verified",verified:true});
  assert.equal(result.cache,"private, no-store");
  assert.equal(result.writes.length,2);assert.equal(result.writes[0].patch.player_verified,true);
});
test("foreign provider owner and database failure do not update either record",async()=>{
  for(const [options,status] of [[{pointer:"vs_old",providerOwner:"foreign"},403],[{pointer:"vs_old",updateError:{message:"fixture"}},500]]){
    const result=await fixture(options);assert.equal(result.status,status);assert.deepEqual(result.writes,[]);
  }
});

test("unverified callers cannot use the privileged lookup; no saved session is a private no-op",async()=>{
  const denied=await fixture({authenticated:false});
  assert.equal(denied.status,401);assert.deepEqual(denied.writes,[]);
  const result=await fixture({hasSession:false});
  assert.equal(result.status,200);assert.deepEqual(result.body,{status:"not_started",verified:false});
  assert.equal(result.cache,"private, no-store");assert.deepEqual(result.writes,[]);
});

test("unstarted identity status does not require Stripe; saved sessions still fail closed",async()=>{
  const missing=await fixture({hasSession:false,providerConfigured:false});
  assert.equal(missing.status,200);assert.deepEqual(missing.body,{status:"not_started",verified:false});assert.deepEqual(missing.writes,[]);
  const existing=await fixture({pointer:"vs_old",providerConfigured:false});
  assert.equal(existing.status,503);assert.deepEqual(existing.writes,[]);
});

async function start({providerUrl="https://verify.stripe.com/v/fixture",active=true,revoking=false,oldMode=false,role="player",enabled=true,authenticated=true,mfa=false,coachAllowed=false,
  previous=null,status="requires_input",foreign=false,changed=false,web=false}={}) {
  const owner="fixture-owner", id="vs_fixture", actions=[];
  let pointer=previous;
  const session={id,status,livemode:false,type:"document",options:{document:{require_matching_selfie:true}},url:providerUrl,client_secret:"web-fixture",
    client_reference_id:foreign?"other":owner,metadata:{user_id:owner,hoopcheck_role:role}};
  const caller={auth:{getUser:async()=>({data:{user:authenticated?{id:owner}:null}})},from(table){
    assert.equal(table,"membership_entitlements");
    return {select(){return this;},eq(key,value){assert.deepEqual([key,value],["user_id",owner]);return this;},async maybeSingle(){return {data:{plan:"pro"}};}};
  }};
  const admin={from(table){
    assert.equal(authenticated,true);
    const filters={}; let columns,patch;
    return {
      select(value){columns=value;return this;},
      eq(key,value){filters[key]=value;return this;},
      is(key,value){filters[key]=value;return this;},
      or(value){assert.equal(value,"identity_verification_status.is.null,identity_verification_status.neq.verified");return this;},
      update(value){patch=value;return this;},
      async upsert(row,options){
        assert.equal(table,"identity_verification_sessions");
        assert.equal(row.user_id,owner);assert.equal(row.stripe_session_id,id);
        assert.equal(options.ignoreDuplicates,true);actions.push("registry");return {};
      },
      async maybeSingle(){
        if(table==="identity_verification_sessions"){assert.deepEqual(filters,{stripe_session_id:previous,user_id:owner});return {data:{user_id:owner}};}
        assert.equal(table,"profiles");assert.equal(filters.id,owner);
        if(columns!=="id") return {data:{account_type:role,identity_verification_status:"requires_input",stripe_identity_verification_session_id:pointer}};
        assert.equal(filters.account_type,role);
        if(patch){
          assert.equal(filters.stripe_identity_verification_session_id,pointer);
          assert.equal(patch.stripe_identity_verification_session_id,id);
          if(changed) return {data:null};
          pointer=id;actions.push("bind");
        }
        return {data:filters.stripe_identity_verification_session_id===pointer || patch ? {id:owner}:null};
      },
    };
  }};
  class Stripe {
    identity={verificationSessions:{
      retrieve:async value=>{assert.equal(value,previous);actions.push("retrieve");return session;},
      create:async (params,options)=>{
        assert.equal(params.client_reference_id,owner);
        assert.equal(params.options.document.require_matching_selfie,true);
        assert.match(options.idempotencyKey,/hoopcheck-identity-v2/);
        actions.push("create");return session;
      },
    }};

  }
  const mod={exports:{}};
  let gateReads=0;
  new Function("require","module","exports","process",js)(name=>{
    if(name==="next/server")return {NextResponse:{json:(body,init)=>Response.json(body,init)}};
    if(name==="stripe")return Stripe;
    if(name==="@supabase/supabase-js")return {createClient:(_,key)=>key==="fixture-admin"?admin:caller};
    if(name.endsWith("/membership-tier"))return {getHoopCheckEntitlements:()=>({canStartCoachIdentityVerification:coachAllowed})};
    if(name.endsWith("/media-session"))return {native2MediaSessionAllowed:async (client,token,user)=>{assert.equal(client,caller);assert.equal(token,"fixture-token");assert.equal(user.id,owner);return !mfa&&active&&(!revoking||gateReads++===0);}};
    if(name.endsWith("/stripe-hosted-identity"))return {stripeHostedIdentityUrl};
    throw Error(name);
  },mod,mod.exports,{env:{
    STRIPE_SECRET_KEY:"sk_test_fixture",VERCEL_ENV:"preview",SUPABASE_SERVICE_ROLE_KEY:"fixture-admin",
    HOOPCHECK_HOSTED_IDENTITY_ENABLED:enabled?"true":"false",
  }});
  const req=new Request("https://fixture.invalid/api/verification/identity",{method:"POST",headers:{Authorization:"Bearer fixture-token",
    ...(web?{}:{"X-HoopCheck-Identity-Flow":oldMode?"native":"app-hosted"})}});
  const response=await mod.exports.POST(req);
  return {status:response.status,body:await response.json(),cache:response.headers.get("cache-control"),actions};
}
test("app-hosted creation binds the exact account before returning only the private Stripe link",async()=>{
  const result=await start();
  assert.deepEqual(result,{status:200,body:{status:"requires_input",url:"https://verify.stripe.com/v/fixture"},
    cache:"private, no-store",actions:["create","registry","bind"]});
});
test("app-hosted role, membership, feature flag, inactive auth and MFA failures never call Stripe",async()=>{
  for(const [params,code] of [[{enabled:false},503],[{authenticated:false},401],[{role:"fan"},403],[{role:"coach"},403],[{mfa:true},403],[{active:false},403],[{oldMode:true},400]]){
    const denied=await start(params);
    assert.equal(denied.status,code);assert.deepEqual(denied.actions,[]);
  }
  assert.equal((await start({role:"coach",coachAllowed:true})).status,200);
});
test("app-hosted retries reuse an owned session; terminal, foreign and stale sessions get no credential",async()=>{
  const previous="vs_fixture";
  assert.deepEqual((await start({previous})).actions,["retrieve"]);
  for(const status of ["processing","verified"]){
    const result=await start({previous,status});
    assert.deepEqual(result.body,{status});assert.deepEqual(result.actions,["retrieve"]);
  }
  const foreign=await start({previous,foreign:true});assert.equal(foreign.status,403);assert.deepEqual(foreign.actions,["retrieve"]);
  const stale=await start({changed:true});assert.equal(stale.status,409);assert.deepEqual(stale.actions,["create","registry"]);
});
test("existing secure website remains a separate launch path",async()=>{
  const result=await start({web:true,enabled:false});
  assert.equal(result.status,200);assert.equal(result.body.url,"https://verify.stripe.com/v/fixture");
  assert.equal(result.cache,"private, no-store");assert.equal(result.body.ephemeralKeySecret,undefined);
});

test("no app credential is returned when the session is revoked or the provider URL is invalid",async()=>{
  for(const providerUrl of [null,"http://verify.stripe.com/v/fixture","https://verify.stripe.com.evil.example/v/fixture","https://verify.stripe.com:8443/v/fixture","https://verify.stripe.com@evil.example/v/fixture","https://verify.stripe.com/v/fixture#fragment"]){
    const result=await start({providerUrl});
    assert.equal(result.status,502);
    assert.equal(result.body.url,undefined);
    assert.equal(result.body.client_secret,undefined);
    assert.equal(result.cache,"private, no-store");
  }
  const revoked=await start({revoking:true});
  assert.equal(revoked.status,403);assert.equal(revoked.body.url,undefined);
});

test("status readback rejects the wrong environment or a weaker provider check before any write",async()=>{
 for(const shape of [{providerLive:true},{providerType:"id_number"},{providerSelfie:false}]){
  const result=await fixture({pointer:"vs_old",...shape});
  assert.equal(result.status,403);
  assert.deepEqual(result.writes,[]);
 }
});
