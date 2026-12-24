import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {fileURLToPath} from "node:url";
import {pilotFailureCode,preflight,productionOrigin,scan} from "./scan-production-reel-pilot.mjs";

const sensitive="fixture-only-private-value";
const env={
 GITHUB_REF:"refs/heads/main",MODE:"check",
 HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED:"true",NEXT_PUBLIC_SUPABASE_URL:productionOrigin,
 HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID:"82rt25",HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME:"Production",
 SUPABASE_SERVICE_ROLE_KEY:"fixture-service",MUX_TOKEN_ID:"fixture-mux-id",MUX_TOKEN_SECRET:sensitive
};
const identity={organization_name:"HoopCheck",environment_id:"82rt25",environment_name:"Production",
 environment_type:"production",permissions:["video:read","video:write","robots:read","robots:write"]};
const fixture=(overrides={})=>{
 const calls=[];
 const args={env:{...env,...overrides.env},
  request:async(url,init)=>{
   assert.equal(url,"https://api.mux.com/system/v1/whoami");
   assert.equal(init.method,"GET");
   assert.equal(init.redirect,"error");
   calls.push("mux_identity");
   if(overrides.requestError)throw Error(sensitive);
   return {ok:true,url,redirected:false,status:200,...overrides.response};
  },
  parse:async()=>{
   if(overrides.parseError)throw Error(sensitive);
   return {data:{...identity,...overrides.identity}};
  },
  clientFactory:(url,key)=>{
   assert.equal(url,productionOrigin);assert.equal(key,env.SUPABASE_SERVICE_ROLE_KEY);
   return {
    storage:{getBucket:async name=>{
     assert.equal(name,"hoopfeed-private-videos");calls.push("private_bucket");
     if(overrides.bucketThrows)throw Object.assign(Error(sensitive),overrides.bucketThrows);
     return {data:{public:false},...overrides.bucket};
    }},
    rpc:async name=>{
     assert.equal(name,"read_durable_reel_catalog");calls.push("durable_catalog");
     if(overrides.catalogThrows)throw Error(sensitive);
     return {data:[],...overrides.catalog};
    }
   };
  }
 };
 return {args,calls};
};

test("check makes only exact read-only requests even when processing approval is true",async()=>{
 const {args,calls}=fixture();
 const result=await scan({...env,HOOPREELS_PILOT_PROCESSING_APPROVED:"true"},
  ({env})=>preflight({...args,env}),()=>assert.fail("check invoked worker"),()=>assert.fail("check polled"));
 assert.equal(result,"preflight_ok");
 assert.deepEqual(calls,["mux_identity","private_bucket","durable_catalog"]);
});
const cases=[
 ["missing Mux config","PREFLIGHT_ENV_INVALID",{env:{HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID:""}},0],
 ["invalid environment label","PREFLIGHT_ENV_INVALID",{env:{HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME:" Production"}},0],
 ["wrong Supabase project","PREFLIGHT_ENV_INVALID",{env:{NEXT_PUBLIC_SUPABASE_URL:"https://invalid.example"}},0],
 ["authorization disabled","PREFLIGHT_ENV_INVALID",{env:{HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED:"false"}},0],
 ["wrong configured Mux name","MUX_ENVIRONMENT_MISMATCH",{env:{HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME:"Other"}},0],
 ["wrong configured Mux ID","MUX_ENVIRONMENT_MISMATCH",{env:{HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID:"other"}},0],
 ...["MUX_TOKEN_ID","MUX_TOKEN_SECRET","SUPABASE_SERVICE_ROLE_KEY"].map(name=>
  ["missing "+name,"PRODUCTION_SECRET_MISSING",{env:{[name]:""}},0]),
 ["invalid secret","PRODUCTION_SECRET_INVALID",{env:{MUX_TOKEN_SECRET:"invalid value"}},0],
 ["Mux 401","MUX_AUTH_FAILED",{response:{ok:false,status:401}},1],
 ["Mux 403","MUX_AUTH_FAILED",{response:{ok:false,status:403}},1],
 ["Mux unavailable","MUX_IDENTITY_UNVERIFIED",{response:{ok:false,status:503}},1],
 ["Mux redirect","MUX_IDENTITY_UNVERIFIED",{response:{redirected:true}},1],
 ["Mux unexpected response URL","MUX_IDENTITY_UNVERIFIED",{response:{url:"https://invalid.example"}},1],
 ["Mux network exception","MUX_IDENTITY_UNVERIFIED",{requestError:true},1],
 ["Mux invalid JSON","MUX_IDENTITY_UNVERIFIED",{parseError:true},1],
 ...["environment_id","environment_name","environment_type","organization_name"].map(name=>
  ["wrong Mux response "+name,"MUX_ENVIRONMENT_MISMATCH",{identity:{[name]:sensitive}},1]),
 ["Mux missing write","MUX_VIDEO_PERMISSIONS_INVALID",{identity:{permissions:["video:read"]}},1],
 ["Mux missing read","MUX_VIDEO_PERMISSIONS_INVALID",{identity:{permissions:["video:write"]}},1],
 ["Mux missing Robots","MUX_ROBOTS_PERMISSIONS_INVALID",{identity:{permissions:["video:read","video:write"]}},1],
 ["Mux missing Robots write","MUX_ROBOTS_PERMISSIONS_INVALID",{identity:{permissions:["video:read","video:write","robots:read"]}},1],
 ["Storage 401","SUPABASE_SERVICE_ROLE_AUTH_FAILED",{bucket:{error:{status:"401",message:sensitive}}},2],
 ["Storage 403","SUPABASE_SERVICE_ROLE_AUTH_FAILED",{bucketThrows:{statusCode:"403"}},2],
 ["catalog 401","SUPABASE_SERVICE_ROLE_AUTH_FAILED",{catalog:{status:401,error:{message:sensitive}}},3],
 ["catalog role denied","SUPABASE_SERVICE_ROLE_AUTH_FAILED",{catalog:{error:{code:"42501",message:sensitive}}},3],
 ["public bucket","PRIVATE_VIDEO_BUCKET_UNVERIFIED",{bucket:{data:{public:true,name:sensitive}}},2],
 ["missing bucket","PRIVATE_VIDEO_BUCKET_UNVERIFIED",{bucket:{error:{status:404,message:sensitive}}},2],
 ["bucket lookup throws","PRIVATE_VIDEO_BUCKET_UNVERIFIED",{bucketThrows:{code:sensitive}},2],
 ["missing catalog RPC","DURABLE_REEL_CATALOG_UNVERIFIED",{catalog:{error:{code:"PGRST202",message:sensitive}}},3],
 ["invalid catalog response","DURABLE_REEL_CATALOG_UNVERIFIED",{catalog:{data:null}},3],
 ["nonempty durable catalog","DURABLE_REEL_CATALOG_UNVERIFIED",{catalog:{data:[{id:sensitive}]}},3],
 ["catalog lookup throws","DURABLE_REEL_CATALOG_UNVERIFIED",{catalogThrows:true},3]
];
for(const [title,code,overrides,count] of cases){
 test(title,async()=>{
  const {args,calls}=fixture(overrides);
  await assert.rejects(preflight(args),error=>{
   assert.equal(pilotFailureCode(error),code);
   assert.equal(error.message,code);
   assert.ok(!String(error.stack).includes(sensitive));
   return true;
  });
  assert.equal(calls.length,count);
 });
}
test("non-main and nonapproved processing cannot call the worker",async()=>{
 await assert.rejects(scan({...env,GITHUB_REF:"refs/heads/not-main"},()=>assert.fail("checked a non-main ref")),
  error=>pilotFailureCode(error)==="PREFLIGHT_ENV_INVALID");
 for(const mode of ["upload","moderation"]){
  await assert.rejects(scan({...env,MODE:mode,POST_ID:"00000000-0000-0000-0000-000000000001"},
   async()=>{},()=>assert.fail("unapproved processing")));
 }
});
test("unknown exceptions cannot select a diagnostic or print provider strings",()=>{
 assert.equal(pilotFailureCode(Object.assign(Error(sensitive),{code:"MUX_AUTH_FAILED"})),"PILOT_OPERATION_HELD");
});
test("CLI prints only a fixed message and exits 2 for a missing secret",()=>{
 const script=fileURLToPath(new URL("./scan-production-reel-pilot.mjs",import.meta.url));
 const result=spawnSync(process.execPath,[script],{env:{...env,SUPABASE_SERVICE_ROLE_KEY:""},encoding:"utf8"});
 assert.equal(result.status,2);
 assert.equal(result.stdout,"");
 assert.equal(result.stderr,"Pilot held [PRODUCTION_SECRET_MISSING]. Inspect durable state before continuing. Do not repeat upload.\n");
});
