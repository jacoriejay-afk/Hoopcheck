import test from "node:test";
import assert from "node:assert/strict";
import {preflight,productionOrigin} from "./check-reviewed-reel-production-pilot.mjs";
const env={HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED:"true",NEXT_PUBLIC_SUPABASE_URL:productionOrigin,
 SUPABASE_SERVICE_ROLE_KEY:"fixture-service",MUX_TOKEN_ID:"fixture-id",MUX_TOKEN_SECRET:"fixture-secret",
 HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID:"fixture-prod",HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME:"HoopCheck Production"};
const data={organization_name:"HoopCheck",environment_id:"fixture-prod",environment_name:"HoopCheck Production",environment_type:"production",permissions:["video:read","video:write","robots:read","robots:write"]};
const fixture=(overrides={})=>{
 const calls=[];
 const args={env:{...env,...overrides.env},request:async(url,init)=>{
  calls.push(["mux",url,init.method]);assert.equal(init.redirect,"error");return {ok:true,redirected:false,url,...overrides.response};
 },parse:async()=>({data:{...data,...overrides.identity}}),clientFactory:(origin,key)=>{
  calls.push(["supabase",origin]);assert.equal(key,env.SUPABASE_SERVICE_ROLE_KEY);
  return {storage:{getBucket:async name=>{calls.push(["bucket",name]);return {data:{public:false},...overrides.bucket};}},
   rpc:async name=>{calls.push(["rpc",name]);return {data:[],...overrides.catalog};}};
 }};
 return {args,calls};
};
test("read-only production preflight confirms only Mux identity + Video and Robots scope, private source bucket and empty catalog",async()=>{
 const {args,calls}=fixture();
 assert.equal(await preflight(args),"preflight_ok_no_media_processed");
 assert.deepEqual(calls,[["mux","https://api.mux.com/system/v1/whoami","GET"],["supabase",productionOrigin],["bucket","hoopfeed-private-videos"],["rpc","read_durable_reel_catalog"]]);
});
test("unapproved, isolated, or incompletely configured preflight never reaches any provider",async()=>{
 for(const changes of [{HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED:"false"},{NEXT_PUBLIC_SUPABASE_URL:"https://vcprqpjkyubzzcjatdpx.supabase.co"},{MUX_TOKEN_SECRET:""},{HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME:"HoopCheck Test"}]){
  const {args,calls}=fixture({env:changes});await assert.rejects(preflight(args));assert.equal(calls.length,0);
 }
});
test("test, wrong-organization, wrong-environment, read-only or redirected Mux credentials never reach Supabase",async()=>{
 for(const overrides of [{identity:{environment_type:"development"}},{identity:{environment_id:"different"}},{identity:{organization_name:"Other"}},{identity:{permissions:["video:read"]}},{identity:{permissions:["video:read","video:write"]}},{identity:{permissions:["video:read","video:write","robots:read"]}},{response:{redirected:true}}]){
  const {args,calls}=fixture(overrides);await assert.rejects(preflight(args));assert.equal(calls.length,1);
 }
});
test("public source bucket, missing catalog contract and previously published media fail preflight",async()=>{
 for(const overrides of [{bucket:{data:{public:true}}},{catalog:{error:{message:"held"}}},{catalog:{data:[{postId:"irrelevant"}]}}]){
  const {args}=fixture(overrides);await assert.rejects(preflight(args));
 }
});
