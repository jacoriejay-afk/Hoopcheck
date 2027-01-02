import test from "node:test";
import assert from "node:assert/strict";
import {signedHandler,TEST_ORIGIN,FUNCTION_PATH,verifiedOperator,checkedPermit} from "./handler.mjs";
import {pins as dormant} from "./pins.mjs";
const pins={browserOrigin:"https://isolated-review-test.vercel.app",sourceSha:"a".repeat(40)};
const now=Date.parse("2027-01-01T12:00:00Z");
const user={id:"11111111-1111-4111-8111-111111111111",role:"authenticated"};
const session="22222222-2222-4222-8222-222222222222";
const claims={sub:user.id,session_id:session,role:"authenticated",iss:TEST_ORIGIN+"/auth/v1",
 aal:"aal2",exp:now/1000+600,amr:[{method:"password",timestamp:now/1000-20}]};
// Only disconnected tests simulate tokens. The real handler always calls GoTrue.
const jwt=c=>["e30",Buffer.from(JSON.stringify(c)).toString("base64url"),"signature"].join(".");
const permit={run_id:"123456",sha:pins.sourceSha,browser_origin:pins.browserOrigin,
 fixture_id:"33333333-3333-4333-8333-333333333333",owner_id:"44444444-4444-4444-8444-444444444444",
 request_id:"55555555-5555-4555-8555-555555555555",operator_id:user.id,claimed_session_id:session,state:"running",
 expires_utc:"2027-01-01T12:04:00Z"};
const req=(over={})=>new Request(TEST_ORIGIN+FUNCTION_PATH,{method:"POST",
 headers:{Origin:pins.browserOrigin,Authorization:"Bearer "+jwt(claims),"Content-Type":"application/json"},
 body:'{"action":"qualify"}',...over});
function mock({failApproval=false,deny=false,failAbsence=false}={}){
 const calls=[];let created, claimed=false;
 const runtime={
  verifyBearer:async token=>{calls.push("verify");assert.equal(token,jwt(claims));return user;},
  claim:async(actor,expected)=>{calls.push("claim");assert.equal(actor.operatorId,user.id);assert.equal(actor.sessionId,session);assert.deepEqual(expected,pins);if(deny||claimed)return null;claimed=true;return permit;},
  qualification:token=>{assert.equal(token,jwt(claims));return {
   query:async statement=>{calls.push("sql");assert.match(statement,/7720368535670470033/);return "b".repeat(32);},
   password:()=>"only-test-password",
   request:async(path,method,body)=>{
    if(method==="POST"){
     calls.push("create");assert.equal(path,"/auth/v1/admin/users");assert.equal(body.id,permit.owner_id);
     created={...body};return created;
    }
    assert.equal(path,"/auth/v1/admin/users/"+permit.owner_id);assert.equal(method,"DELETE");calls.push("delete");return null;
   },
   signedApprove:async id=>{calls.push("approve");assert.equal(id,permit.request_id);return !failApproval;},
   fixtureLookup:async id=>{assert.equal(id,permit.owner_id);calls.push("lookup");return Response.json(created);}
  };},
  verifyAbsence:async p=>{assert.equal(p.owner_id,permit.owner_id);calls.push("absence");if(failAbsence)throw Error("failed");},
  finish:async(p,actor,state)=>{assert.equal(state,"cleaned");calls.push("finish");},
  holdClaim:async(row,actor,expected)=>{calls.push("hold");assert.equal(row.run_id,permit.run_id);assert.equal(actor.operatorId,user.id);assert.deepEqual(expected,pins);},close:async()=>{calls.push("close");}
 };
 return {calls,connect:async()=>runtime};
}
test("default source, mismatched origins, arbitrary fixture body and missing bearer deny before connect",async()=>{
 let count=0; const connect=async()=>{count++;throw Error("no");};
 assert.equal((await signedHandler(dormant,connect,()=>now)(req())).status,404);
 const handler=signedHandler(pins,connect,()=>now);
 assert.equal((await handler(req({headers:{Origin:"https://outside.example"}}))).status,404);
 assert.equal((await handler(req({body:'{"action":"qualify","owner_id":"other"}'}))).status,400);
 assert.equal((await handler(req({headers:{Origin:pins.browserOrigin}}))).status,401);
 assert.equal(count,0);
});
test("operator token must be fresh, Test-bound and nonanonymous",()=>{
 assert.equal(verifiedOperator(jwt(claims),user,now).operatorId,user.id);
 for(const patch of [{iss:"https://other.supabase.co/auth/v1"},{sub:session},{is_anonymous:true},{exp:now/1000-1},{amr:[]},{client_id:"other"}]){
  assert.throws(()=>verifiedOperator(jwt({...claims,...patch}),user,now));
 }
});
test("one signed permit guards the exact fixture and independent absence before finish",async()=>{
 const m=mock();const handler=signedHandler(pins,m.connect,()=>now);
 assert.equal((await handler(req())).status,200);
 assert.deepEqual(m.calls,["verify","claim","sql","create","sql","approve","sql","lookup","sql","sql","delete","sql","absence","finish","close"]);
 assert.equal((await handler(req())).status,403);
 assert.equal(m.calls.filter(x=>x==="create").length,1);
});
test("failed signed approval cleans only exact fixture and holds permit",async()=>{
 const m=mock({failApproval:true});assert.equal((await signedHandler(pins,m.connect,()=>now)(req())).status,409);
 assert.ok(m.calls.includes("delete"));assert.ok(m.calls.includes("hold"));assert.ok(!m.calls.includes("finish"));
});
test("failed independent absence blocks completion",async()=>{
 const m=mock({failAbsence:true});assert.equal((await signedHandler(pins,m.connect,()=>now)(req())).status,409);
 assert.ok(m.calls.includes("hold"));assert.ok(!m.calls.includes("finish"));
});
test("denied permit never creates a fixture",async()=>{
 const m=mock({deny:true});assert.equal((await signedHandler(pins,m.connect,()=>now)(req())).status,403);
 assert.deepEqual(m.calls,["verify","claim","close"]);
});

test("a claim that expires before local validation is held without creating a fixture",async()=>{
 const m=mock();let reads=0;
 const handler=signedHandler(pins,m.connect,()=>++reads===1?now:now+300000);
 assert.equal((await handler(req())).status,409);
 assert.deepEqual(m.calls,["verify","claim","hold","close"]);
});

test("checked permit carries only the verified session and pinned origin",()=>{
 const actor=verifiedOperator(jwt(claims),user,now);
 const scoped=checkedPermit(permit,actor,pins,now);
 assert.equal(scoped.session_id,session);
 assert.equal(scoped.browser_origin,pins.browserOrigin);
 assert.throws(()=>checkedPermit({...permit,claimed_session_id:user.id},actor,pins,now));
});

test("held diagnostics contain only fixed stages and preserve cleanup",async()=>{
 const stages=[];const secret="sensitive-error-detail";
 const fail=async()=>{throw Error(secret);};
 assert.equal((await signedHandler(pins,fail,()=>now,s=>stages.push(s))(req())).status,409);
 const m=mock({failAbsence:true});
 assert.equal((await signedHandler(pins,m.connect,()=>now,s=>stages.push(s))(req())).status,409);
 assert.deepEqual(stages,["connect","verify_absence"]);
 assert.ok(m.calls.includes("hold"));assert.ok(m.calls.includes("close"));
});
test("diagnostic failure cannot interrupt a held response",async()=>{
 const handler=signedHandler(pins,async()=>{throw Error("private");},()=>now,()=>{throw Error("logger");});
 assert.equal((await handler(req())).status,409);
});

import {checkedConnectionConfig} from "./handler.mjs";
test("connection setup reports only fixed failure stages and preserves Test restrictions",async()=>{
 const direct="postgresql://postgres:example-password@db.oibsppyngtbfaitlxlvl.supabase.co:5432/postgres";
 const pool="postgres://postgres.oibsppyngtbfaitlxlvl:example-password@region.pooler.supabase.com:6543/postgres?sslmode=require";
 const env={SUPABASE_URL:TEST_ORIGIN,SUPABASE_SERVICE_ROLE_KEY:"example-service-key-000000000",SUPABASE_DB_URL:direct};
 const check=patch=>checkedConnectionConfig(name=>({...env,...patch})[name]);
 assert.equal(check({}).dbUrl,direct);
 assert.equal(check({SUPABASE_DB_URL:pool}).dbUrl,pool);
 for(const [patch,stage] of [
  [{SUPABASE_URL:"https://other.supabase.co"},"connect_api_origin"],
  [{SUPABASE_SERVICE_ROLE_KEY:"secret"},"connect_service_key"],
  [{SUPABASE_DB_URL:""},"connect_db_missing"],
  [{SUPABASE_DB_URL:"secret-invalid"},"connect_db_url"],
  [{SUPABASE_DB_URL:direct.replace("oibsppyngtbfaitlxlvl","other")},"connect_db_target"],
  [{SUPABASE_DB_URL:pool+"&options=secret"},"connect_db_options"],
  [{SUPABASE_DB_URL:direct+"?sslmode=disable"},"connect_db_options"]
 ]){
  assert.throws(()=>check(patch),new RegExp("^Error: "+stage+"$"));
  const stages=[];
  assert.equal((await signedHandler(pins,async()=>check(patch),()=>now,s=>stages.push(s))(req())).status,409);
  assert.deepEqual(stages,[stage]);
 }
 assert.throws(()=>checkedConnectionConfig(()=>{throw Error("private-value")}),/^Error: connect_env_read$/);
 const stages=[];
 assert.equal((await signedHandler(pins,async()=>{throw Error("private-value")},()=>now,s=>stages.push(s))(req())).status,409);
 assert.deepEqual(stages,["connect"]);
});
