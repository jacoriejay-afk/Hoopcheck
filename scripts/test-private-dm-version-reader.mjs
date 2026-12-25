import test from "node:test";
import assert from "node:assert/strict";
import {createIsolatedDmVersionReader as create} from "../lib/hoopchat/private-dm-version-reader.mjs";
const now=1700000000000;
const testOrigin="https://oibsppyngtbfaitlxlvl.supabase.co";
const mockPublishable="sb_publishable_mock_not_a_real_key_1234567890";
const owner="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", attachment="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
 scan="cccccccc-cccc-4ccc-8ccc-cccccccccccc", obj="dddddddd-dddd-4ddd-8ddd-dddddddddddd",
 permit="eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee", thread="ffffffff-ffff-4fff-8fff-ffffffffffff";
const scope={bucket:"hoop-dm-media",attachment_id:attachment,scan_id:scan,owner_id:owner,object_id:obj,version:"v-a",path:thread+"/"+owner+"/"+attachment+"/tiny.png",slot:"source",kind:"photo",expectedSize:4,maxBytes:100,expires:now+60000};
const state={...scope,state:"claimed",archived_at:null,is_delete_marker:false,is_versioned:false,public:false,size:4,mime:"image/png",etag:'"fixture"'};
function token(overrides={}){return "e30."+Buffer.from(JSON.stringify({role:"hoopcheck_dm_immutable_storage_reader",iss:"https://oibsppyngtbfaitlxlvl.supabase.co/auth/v1",aud:"authenticated",jti:permit,sub:owner,iat:now/1000,exp:now/1000+30,dm_claim:scope,...overrides})).toString("base64url")+".testsignature"}
const info={id:obj,name:scope.path,version:scope.version,bucket_id:scope.bucket,size:4,content_type:"image/png",content_encoding:null,etag:state.etag,archived_at:null,is_delete_marker:false,is_versioned:false};
function fixture({jwt=token(),proof=state,after=state,providerInfo=info,body=Buffer.from("demo"),headers={},status=200,redirected=false,clock=()=>now,key=mockPublishable,origin=testOrigin}={}){
 let authorizations=0,confirmations=0,requests=[];
 const reader=create({enabled:true,projectOrigin:origin,publishableApiKey:key,now:clock,authorizeExact:async()=>{authorizations++;return {permit_id:permit,bearer:jwt,proof}},
 confirmExact:async()=>{confirmations++;return after},fetchImpl:async(u,opts)=>{
   requests.push({u,method:opts.method,redirect:opts.redirect,headerNames:Object.keys(opts.headers),publishableMatches:opts.headers.apikey===mockPublishable,bearerMatches:opts.headers.Authorization==="Bearer "+jwt});
   if(redirected&&!u.includes("/info/"))return {status:200,redirected:true};
   const r=u.includes("/info/")?new Response(JSON.stringify(providerInfo),{headers:{"Content-Type":"application/json"}}):
    new Response(body,{status,headers:{"Content-Type":"image/png","Content-Length":"4",ETag:state.etag,...headers}});
   Object.defineProperty(r,"url",{value:u});return r;
 }});
 return {reader,requests,counts:()=>({authorizations,confirmations})};
}
test("enabled, explicit dependencies required",()=>{assert.equal(create(),null);assert.equal(create({enabled:true}),null)});
test("publishable gateway key and exact Test project binding required before authorization",()=>{
 for(const key of [null,"", "sb_secret_mock_not_a_real_key_1234567890",token(),"sb_publishable_bad\nheader","sb_publishable_short"]) {
  const f=fixture({key});assert.equal(f.reader,null);assert.deepEqual(f.counts(),{authorizations:0,confirmations:0});assert.equal(f.requests.length,0);
 }
 for(const origin of [null,"https://production.invalid",testOrigin+"/",testOrigin+"@other.invalid"]){const f=fixture({origin});assert.equal(f.reader,null);assert.equal(f.requests.length,0)}
});
test("exact authenticated info and GET, then catalog confirmation; one use",async()=>{
 const f=fixture(),v=await f.reader(scope);assert.equal(v.bytes.toString(),"demo");assert.deepEqual(f.counts(),{authorizations:1,confirmations:1});
 assert.equal(f.requests.length,2);
 for(const r of f.requests){const u=new URL(r.u);assert.equal(u.origin,"https://oibsppyngtbfaitlxlvl.supabase.co");assert.equal(u.searchParams.get("versionId"),"v-a");assert.equal(r.redirect,"error");assert.equal(r.method,"GET");assert.deepEqual(r.headerNames,["apikey","Authorization","Accept-Encoding"]);assert.equal(r.publishableMatches,true);assert.equal(r.bearerMatches,true)}
 assert.equal(await f.reader(scope),null);assert.equal(f.counts().authorizations,1);
});
test("scope and claim rejected before authorization",async()=>{
 for(const change of [{bucket:"other"},{path:"../secret"},{owner_id:obj},{expires:now},{maxBytes:1010000000},{scan_id:"bad"},{expectedSize:null}]){
  const f=fixture();assert.equal(await f.reader({...scope,...change}),null);assert.equal(f.counts().authorizations,0);
 }
});
test("role, issuer, scope, expiry, permit mismatches refuse before fetch",async()=>{
 for(const patch of [{role:"service_role"},{role:"authenticated"},{iss:"https://prod.invalid/auth/v1"},{exp:now/1000},{exp:now/1000+301},{jti:obj},{sub:obj},{dm_claim:{...scope,version:"wrong"}}]){
  const f=fixture({jwt:token(patch)});assert.equal(await f.reader(scope),null);assert.equal(f.requests.length,0);
 }
});
test("catalog mismatch, archived or versioned object refused before fetch",async()=>{
 for(const patch of [{owner_id:obj},{archived_at:"x"},{is_versioned:true},{is_delete_marker:true},{state:"finished"},{size:5},{public:true}]){
  const f=fixture({proof:{...state,...patch}});assert.equal(await f.reader(scope),null);assert.equal(f.requests.length,0);
 }
});
test("provider info exact current identity and version fail closed",async()=>{
 for(const patch of [{id:permit},{version:"wrong"},{archived_at:"x"},{is_delete_marker:true},{is_versioned:true},{name:"wrong"},{size:5},{etag:"wrong"},{content_encoding:"gzip"}]){
  const f=fixture({providerInfo:{...info,...patch}});assert.equal(await f.reader(scope),null);assert.equal(f.requests.length,1);
 }
});
test("GET must match full bounded response, no redirects or partial bytes",async()=>{
 for(const options of [{headers:{"Content-Length":"5"}},{headers:{ETag:"wrong"}},{headers:{"Content-Encoding":"gzip"}},{body:Buffer.from("toolong")},{body:Buffer.from("x")},{status:206},{redirected:true}]){
  const f=fixture(options);assert.equal(await f.reader(scope),null);assert.equal(f.counts().confirmations,0);
 }
});
test("after-read catalog drift cannot deliver bytes",async()=>{for(const patch of [{version:"wrong"},{state:"finished"},{owner_id:obj},{etag:"wrong"}]){const f=fixture({after:{...state,...patch}});assert.equal(await f.reader(scope),null);assert.equal(f.counts().confirmations,1)}});
test("single scan and scope fence even after failed read",async()=>{const f=fixture({providerInfo:{...info,version:"wrong"}});assert.equal(await f.reader(scope),null);assert.equal(await f.reader(scope),null);assert.equal(await f.reader({...scope,scan_id:obj,slot:"rendition",expectedSize:null}),null);assert.equal(f.counts().authorizations,1)});
