import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";

// Exercise the actual request handler without Deno, network, credentials or admin clients.
// Only imports beyond the anonymous route/body/token-shape boundary are replaced with fail-closed stubs.
const source=await readFile(new URL("../supabase/functions/_shared/owner-market-oidc-qa.mjs",import.meta.url),"utf8");
const jose='import * as jose from "npm:jose@6.1.3";';
const supabase='import {createClient} from "npm:@supabase/supabase-js@2.76.1";';
assert.ok(source.includes(jose)&&source.includes(supabase));
const offlineSource=source.replace(jose,'const jose = new Proxy({}, {get(){throw Error("unexpected JOSE access")}});').replace(supabase,'const createClient=()=>{throw Error("unexpected admin client")};');
const {OWNER_SCOPE,MARKET_SCOPE,handler,binds}=await import("data:text/javascript;base64,"+Buffer.from(offlineSource).toString("base64"));
const origin="https://oibsppyngtbfaitlxlvl.supabase.co";
const body={permit:"00000000-0000-4000-8000-000000000001",run:"1",revision:"a".repeat(40),proof:"b".repeat(64),action:"config"};

async function stageFor(scope,url,{method="POST",type="application/json",payload=body}={}){
 const messages=[];
 const originalWarn=console.warn;
 let envCalls=0;
 try{
 console.warn=(...args)=>messages.push(args);
 const handle=handler(scope,{env:()=>{envCalls++;throw Error("unexpected managed env access")}});
 const req=new Request(url,{method,headers:{"content-type":type},...(method==="GET"?{}:{body:JSON.stringify(payload)})});
 const response=await handle(req);
 assert.equal(response.status,403);
 assert.deepEqual(await response.json(),{error:"held"});
 assert.equal(response.headers.get("cache-control"),"no-store");
 assert.equal(envCalls,0);
 assert.equal(messages.length,1);
 assert.equal(messages[0][0],"HC_QA_HELD_STAGE");
 return messages[0][1];
 }finally{console.warn=originalWarn}
}

test("exact Edge routing and anonymous requests reach token shape only",async t=>{
 for(const scope of [OWNER_SCOPE,MARKET_SCOPE]){
 const other=scope===OWNER_SCOPE?MARKET_SCOPE:OWNER_SCOPE;
 const full=origin+"/functions/v1/"+scope.slug;
 const internal="http://localhost:9000/"+scope.slug;
 const internalHttps=origin+"/"+scope.slug;
 for(const [url,type] of [[full,"application/json"],[internal,"application/json"],[internalHttps,"application/json"],[internal,"Application/JSON; charset=UTF-8"],[full,"application/json;charset=utf-8"]]){
 await t.test(scope.kind+" admits exact wire route "+url+" "+type,async()=>{
 assert.equal(await stageFor(scope,url,{type}),"token_shape");
 });
 }
 for(const url of [full+"/",full+"?x=1",full+"?",full+"#x",internal+"#x",internal+"?x=1",internal+"/sub",internal+"/",origin+"/functions/v1/"+other.slug, "http://localhost:9000/"+other.slug, "https://bad-project.supabase.co/functions/v1/"+scope.slug, origin+"/other/"+scope.slug, "http://localhost:9000/%"+scope.slug.charCodeAt(0).toString(16)+scope.slug.slice(1)]){
 await t.test(scope.kind+" rejects "+url,async()=>assert.equal(await stageFor(scope,url),"route"));
 }
 for(const type of ["text/plain","application/json; charset=iso-8859-1","application/json; boundary=test","application/jsonp"]){
 await t.test(scope.kind+" rejects "+type,async()=>assert.equal(await stageFor(scope,internal,{type}),"route"));
 }
 await t.test(scope.kind+" rejects non-POST",async()=>assert.equal(await stageFor(scope,internal,{method:"PUT"}),"route"));
 await t.test(scope.kind+" rejects malformed body",async()=>assert.equal(await stageFor(scope,internal,{payload:{...body,revision:"bad"}}),"body"));
 await t.test(scope.kind+" rejects action outside schema",async()=>assert.equal(await stageFor(scope,internal,{payload:{...body,action:"other"}}),"body"));
 }
});

test("external canonical OIDC audience remains mandatory and cross-scope rejected",()=>{
 for(const scope of [OWNER_SCOPE,MARKET_SCOPE]){
 const other=scope===OWNER_SCOPE?MARKET_SCOPE:OWNER_SCOPE;
 const now=1800000000;
 const claim={iss:"https://token.actions.githubusercontent.com",aud:origin+"/functions/v1/"+scope.slug,sub:"repo:jacoriejay-afk/Hoopcheck:environment:"+scope.env,repository:"jacoriejay-afk/Hoopcheck",repository_owner:"jacoriejay-afk",repository_id:"1398296057",repository_owner_id:"336123767",environment:scope.env,ref:"refs/heads/main",ref_type:"branch",event_name:"workflow_dispatch",runner_environment:"github-hosted",actor:"jacoriejay-afk",actor_id:"336123767",run_id:body.run,run_attempt:"1",workflow_ref:"jacoriejay-afk/Hoopcheck/"+scope.workflow+"@refs/heads/main",workflow_sha:body.revision,sha:body.revision,jti:"fixture",iat:now-1,nbf:now-601,exp:now+599};
 assert.equal(binds(claim,scope,body,now),true);
 assert.equal(binds({...claim,aud:origin+"/"+scope.slug},scope,body,now),false);
 assert.equal(binds({...claim,aud:"http://localhost:9000/"+scope.slug},scope,body,now),false);
 assert.equal(binds({...claim,aud:origin+"/functions/v1/"+other.slug},scope,body,now),false);
 assert.equal(binds({...claim,nbf:now-602},scope,body,now),false);
 assert.equal(binds({...claim,run_attempt:"2"},scope,body,now),false);
 }
});
