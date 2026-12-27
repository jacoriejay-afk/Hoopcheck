import test from "node:test";
import assert from "node:assert/strict";
import {STEPS,POLICY} from "./engine.mjs";
const permit="11111111-1111-4111-8111-111111111111",ownerId="22222222-2222-4222-8222-222222222222",requestId="33333333-3333-4333-8333-333333333333",fence="44444444-4444-4444-8444-444444444444";
const revision="a".repeat(40),intakeRun="100",prepRun="101";

test("actual protected prep runner executes the real existing scope effects through only mocked Test transport",async()=>{
 const oldEnv=process.env,oldFetch=globalThis.fetch,oldLog=console.log,oldError=console.error,oldExit=process.exitCode;
 const logs=[],err=[],events=[],receipts=[];let banned=false,captured=false;
 const ref="oibsppyngtbfaitlxlvl",origin="https://"+ref+".supabase.co";
 const token=role=>Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url")+"."+Buffer.from(JSON.stringify({ref,role,iss:"supabase",iat:1,exp:Math.floor(Date.now()/1000)+3600})).toString("base64url")+"."+Buffer.alloc(32).toString("base64url");
 const user={id:ownerId,email:"d5-step6-"+permit+"@example.invalid",email_confirmed_at:new Date().toISOString(),role:"authenticated"};
 const inventory={stripe:{subscriptions:0,trial_claims:0},apple:{memberships:0,owners:0,transactions:0,intents:0,trials:0,payment_history:0},play:{memberships:0,claims:0,intents:0,replacements:0,fulfillments:0,supersessions:0,regions:0},ambassador:{grants:0,attributions:0,commissions:0,payouts:0,audit:0},complete_retention_proof:false,provider_reconciliation_required:true};
 const json=x=>new Response(JSON.stringify(x),{status:200,headers:{"content-type":"application/json"}});
 try{
  process.env={D5_PREP_ENABLED:"true",D5_PREP_MODE:"prepare",D5_PREP_PERMIT:permit,D5_PREP_REQUEST:requestId,D5_PREP_OWNER:ownerId,GITHUB_REPOSITORY_ID:"1398296057",GITHUB_ACTOR_ID:"336123767",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",GITHUB_REF:"refs/heads/main",GITHUB_RUN_ID:prepRun,GITHUB_SHA:revision,
   NEXT_PUBLIC_SUPABASE_URL:origin,ACCOUNT_DELETION_EXPECTED_PROJECT_REF:ref,ACCOUNT_DELETION_APPROVED_POLICY_VERSION:POLICY,ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:token("service_role"),ACCOUNT_DELETION_COMPLETION_API_KEY:"mock-only",ACCOUNT_DELETION_COMPLETION_ENCRYPTION_KEY:Buffer.alloc(32).toString("base64"),
   ACCOUNT_DELETION_PRIVATE_SCHEDULER_ENABLED:"true",ACCOUNT_DELETION_WORKER_ENABLED:"true",ACCOUNT_DELETION_PUBLIC_LAUNCH_COMPOSITION_ENABLED:"true"};
  console.log=(s)=>logs.push(s);console.error=(s)=>err.push(s);
  globalThis.fetch=async(input,init={})=>{
   const u=new URL(typeof input==="string"||input instanceof URL?input:input.url);
   assert.equal(u.origin,origin);const method=init.method??"GET";
   if(u.pathname==="/auth/v1/admin/users/"+ownerId){events.push("auth:"+method);if(method==="PUT"){banned=true;assert.equal(JSON.parse(init.body).ban_duration,"8760h");}return json(user);}
   const name=u.pathname.split("/").at(-1),b=JSON.parse(init.body??"{}");
   assert.equal(b.p_request,requestId);assert.equal(b.p_owner,ownerId);
   events.push(name);
   if(name==="claim_exact_apple_step6_preparation")return json({requestId,ownerId,fence,policyVersion:POLICY,completed:[]});
   assert.equal(b.p_fence,fence);
   if(name==="read_exact_apple_step6_preparation")return json({next_step:receipts.length+1,lease_until:new Date(Date.now()+60000).toISOString(),receipts:[...receipts]});
   if(name==="checkpoint_account_deletion_worker"){
    assert.equal(b.p_step,STEPS[receipts.length][0]);assert.equal(b.p_receipt,STEPS[receipts.length][1]);receipts.push({step:receipts.length+1,receipt:b.p_receipt});return json(true);
   }
   if(name==="account_deletion_completion_action"){
    assert.ok(["capture_read","capture"].includes(b.p_action));if(b.p_action==="capture"){assert.match(b.p_envelope,/^v1\./);captured=true;}return json({ok:true});
   }
   if(name==="verify_deletion_auth_login_block")return json(banned);
   if(name==="deletion_billing_inventory")return json(inventory);
   if(name==="deletion_billing_retention_preserve")return json({recorded:true,inventory_digest:"a".repeat(32),streams:Object.fromEntries(["stripe","apple","play","ambassador"].map(s=>[s,{status:"empty_attested",count:0}]))});
   if(name==="deletion_billing_retention_proof")return json({verified:true,policy_version:POLICY,retention_policy_version:"hoopcheck-billing-retention-v1-owner-approved-20261225",retention_rule:"F5-20261225",inventory_digest:"a".repeat(32),streams:Object.fromEntries(["stripe","apple","play","ambassador"].map(s=>[s,{status:"empty_attested",retained:0}]))});
   assert.ok(["assert_account_deletion_worker","verify_approved_deletion_account_frozen","freeze_approved_deletion_account","assert_deletion_frozen_session_step","verify_deletion_session_absence"].includes(name),name);return json(true);
  };
  await import("./runner.mjs?mock-preparation");
  assert.deepEqual(err,[]);assert.equal(process.exitCode,oldExit);
  assert.equal(receipts.length,5);assert.ok(banned&&captured);
  assert.equal(JSON.parse(logs.at(-1)).state,"prepared_step6");
  assert.ok(!events.includes("claim_account_deletion_worker"));
 }finally{process.env=oldEnv;globalThis.fetch=oldFetch;console.log=oldLog;console.error=oldError;process.exitCode=oldExit;}
});

test("actual intake uses one reserved synthetic Auth creation and genuine user bearer for the existing signed request, then signs out and seals",async()=>{
 const oldEnv=process.env,oldFetch=globalThis.fetch,oldLog=console.log,oldError=console.error,oldExit=process.exitCode;
 const ref="oibsppyngtbfaitlxlvl",origin="https://"+ref+".supabase.co",logs=[],err=[],events=[];
 const token=(role,extra={})=>Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url")+"."+Buffer.from(JSON.stringify({ref,role,iss:"supabase",iat:1,exp:Math.floor(Date.now()/1000)+3600,...extra})).toString("base64url")+"."+Buffer.alloc(32).toString("base64url");
 const service=token("service_role"),anon=token("anon"),access=token("authenticated",{sub:ownerId,exp:Math.floor(Date.now()/1000)+3600,session_id:fence});
 const email="d5-step6-"+permit+"@example.invalid";
 const user={id:ownerId,email,email_confirmed_at:new Date().toISOString(),aud:"authenticated",role:"authenticated",created_at:new Date().toISOString(),app_metadata:{provider:"email"},user_metadata:{}};
 const json=x=>new Response(JSON.stringify(x),{status:200,headers:{"content-type":"application/json"}});
 try{
  process.env={D5_PREP_ENABLED:"true",D5_PREP_MODE:"intake",D5_PREP_PERMIT:permit,D5_PREP_TEST_ANON_KEY:anon,GITHUB_REPOSITORY_ID:"1398296057",GITHUB_ACTOR_ID:"336123767",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",GITHUB_REF:"refs/heads/main",GITHUB_RUN_ID:intakeRun,GITHUB_SHA:revision,NEXT_PUBLIC_SUPABASE_URL:origin,ACCOUNT_DELETION_EXPECTED_PROJECT_REF:ref,ACCOUNT_DELETION_APPROVED_POLICY_VERSION:POLICY,ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:service};
  let password;
  console.log=s=>logs.push(s);console.error=s=>err.push(s);
  globalThis.fetch=async(input,init={})=>{
   const u=new URL(typeof input==="string"||input instanceof URL?input:input.url),h=new Headers(init.headers),b=JSON.parse(init.body??"{}");
   assert.equal(u.origin,origin);assert.equal(init.method,"POST");
   if(u.pathname==="/rest/v1/rpc/apple_step6_prep_intake"){
    assert.equal(h.get("authorization"),"Bearer "+service);assert.equal(b.p_permit,permit);
    events.push(b.p_mode);
    if(b.p_mode==="reserve")return json({state:"reserved",email});
    assert.equal(b.p_owner,ownerId);assert.equal(b.p_request,requestId);return json({state:"sealed",owner_id:ownerId,request_id:requestId});
   }
   if(u.pathname==="/auth/v1/admin/users"){
    events.push("create");assert.equal(h.get("authorization"),"Bearer "+service);assert.equal(b.email,email);assert.equal(b.email_confirm,true);assert.ok(b.password.length>=40);password=b.password;return json(user);
   }
   if(u.pathname==="/auth/v1/token"){
    events.push("sign-in");assert.equal(h.get("apikey"),anon);assert.equal(b.email,email);assert.equal(b.password,password);
    return json({access_token:access,refresh_token:"mock-refresh",token_type:"bearer",expires_in:3600,user});
   }
   if(u.pathname==="/rest/v1/rpc/record_verified_account_deletion_request"){
    events.push("signed-request");assert.equal(h.get("authorization"),"Bearer "+access);assert.equal(h.get("apikey"),anon);
    assert.deepEqual(b,{p_confirm:"DELETE",p_mode:"as_soon_as_possible"});return json([{request_id:requestId,request_status:"pending"}]);
   }
   if(u.pathname==="/auth/v1/logout"){events.push("sign-out");assert.equal(h.get("authorization"),"Bearer "+access);assert.equal(u.searchParams.get("scope"),"global");return new Response(null,{status:204});}
   assert.fail("unexpected Test route");
  };
  await import("./runner.mjs?mock-intake");
  assert.deepEqual(err,[]);assert.equal(process.exitCode,oldExit);assert.deepEqual(events,["reserve","create","sign-in","signed-request","sign-out","seal"]);
  assert.deepEqual(JSON.parse(logs.at(-1)),{state:"intake_sealed",permit,request_id:requestId,owner_id:ownerId});
  assert.ok(!logs.join("").includes(email)&&!logs.join("").includes(password)&&!logs.join("").includes(access));
 }finally{process.env=oldEnv;globalThis.fetch=oldFetch;console.log=oldLog;console.error=oldError;process.exitCode=oldExit;}
});

test("actual runner rejects malformed, wrong-project and wrong-issuer legacy keys before network",async()=>{
 const oldEnv=process.env,oldFetch=globalThis.fetch,oldError=console.error,oldExit=process.exitCode;
 const ref="oibsppyngtbfaitlxlvl",origin="https://"+ref+".supabase.co",errors=[];let network=0;
 const token=claims=>Buffer.from(JSON.stringify({alg:"HS256",typ:"JWT"})).toString("base64url")+"."+Buffer.from(JSON.stringify({ref,role:"service_role",iss:"supabase",iat:1,exp:Math.floor(Date.now()/1000)+3600,...claims})).toString("base64url")+"."+Buffer.alloc(32).toString("base64url");
 try{
  globalThis.fetch=async()=>{network++;throw Error("unexpected network");};console.error=s=>errors.push(s);
  for(const [i,key] of ["e30.payload.fixture",token({ref:"ucbdceaieyenljcwlhnj"}),token({iss:"foreign"}),token({role:"anon"})].entries()){
   process.env={D5_PREP_ENABLED:"true",D5_PREP_MODE:"prepare",D5_PREP_PERMIT:permit,D5_PREP_REQUEST:requestId,D5_PREP_OWNER:ownerId,GITHUB_REPOSITORY_ID:"1398296057",GITHUB_ACTOR_ID:"336123767",GITHUB_EVENT_NAME:"workflow_dispatch",GITHUB_RUN_ATTEMPT:"1",GITHUB_REF:"refs/heads/main",GITHUB_RUN_ID:prepRun,GITHUB_SHA:revision,NEXT_PUBLIC_SUPABASE_URL:origin,ACCOUNT_DELETION_EXPECTED_PROJECT_REF:ref,ACCOUNT_DELETION_APPROVED_POLICY_VERSION:POLICY,ACCOUNT_DELETION_PRIVATE_SERVICE_ROLE_KEY:key};
   await import("./runner.mjs?invalid-"+i);assert.equal(process.exitCode,1);
  }
  assert.equal(network,0);assert.equal(errors.length,4);
 }finally{process.env=oldEnv;globalThis.fetch=oldFetch;console.error=oldError;process.exitCode=oldExit;}
});
