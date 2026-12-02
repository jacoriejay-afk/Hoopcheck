import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../app/api/verification/identity/route.ts", import.meta.url), "utf8");
const js = ts.transpileModule(source, {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;

async function fixture({pointer="vs_new",role="player",providerOwner="fixture-owner",updateError=null}={}) {
  const owner="fixture-owner", sessionId="vs_old", writes=[];
  const state={pointer,role};
  const profile={account_type:"player",stripe_identity_verification_session_id:sessionId};
  const caller={auth:{getUser:async token=>{assert.equal(token,"fixture-token");return {data:{user:{id:owner}},error:null};}},from(table){
    assert.equal(table,"profiles");
    return {select(){return this;},eq(key,value){assert.equal(key,"id");assert.equal(value,owner);return this;},async maybeSingle(){return {data:profile,error:null};}};
  }};
  const admin={from(table){
    const conditions={};let operation,patch;
    return {select(){return this;},eq(key,value){conditions[key]=value;return this;},update(value){operation="update";patch=value;return this;},
      async maybeSingle(){
        if(table==="identity_verification_sessions"&&!operation){assert.equal(conditions.stripe_session_id,sessionId);return {data:{user_id:owner},error:null};}
        assert.equal(table,"profiles");assert.equal(operation,"update");
        assert.deepEqual(conditions,{id:owner,account_type:"player",stripe_identity_verification_session_id:sessionId});
        if(updateError)return {data:null,error:updateError};
        if(state.pointer!==conditions.stripe_identity_verification_session_id||state.role!==conditions.account_type)return {data:null,error:null};
        writes.push({table,patch});return {data:{id:owner},error:null};
      },
      then(resolve,reject){return Promise.resolve().then(()=>{assert.equal(table,"identity_verification_sessions");assert.deepEqual(conditions,{stripe_session_id:sessionId,user_id:owner});writes.push({table,patch});return {error:null};}).then(resolve,reject);}
    };
  }};
  class Stripe {identity={verificationSessions:{retrieve:async id=>{assert.equal(id,sessionId);return {id:sessionId,status:"verified",client_reference_id:providerOwner,metadata:{user_id:providerOwner,hoopcheck_role:"player"}};}}};}
  const routeModule={exports:{}};
  const requireMock=name=>{
    if(name==="next/server")return {NextResponse:{json:(body,init)=>Response.json(body,init)}};
    if(name==="stripe")return Stripe;
    if(name==="@supabase/supabase-js")return {createClient:(_url,key)=>key==="fixture-admin"?admin:caller};
    if(name.endsWith("/membership-tier"))return {getHoopCheckEntitlements(){throw Error("Unexpected purchase lookup");}};
    throw Error("Unexpected import "+name);
  };
  const env={STRIPE_SECRET_KEY:"sk_test_fixture",VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"fixture-public",SUPABASE_SERVICE_ROLE_KEY:"fixture-admin"};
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
  assert.equal(result.writes.length,2);assert.equal(result.writes[0].patch.player_verified,true);
});
test("foreign provider owner and database failure do not update either record",async()=>{
  for(const [options,status] of [[{pointer:"vs_old",providerOwner:"foreign"},403],[{pointer:"vs_old",updateError:{message:"fixture"}},500]]){
    const result=await fixture(options);assert.equal(result.status,status);assert.deepEqual(result.writes,[]);
  }
});
