import test from "node:test";
import assert from "node:assert/strict";
import {createPrivateMediaAdapter,runPrivateMediaQualification} from "./adapter.mjs";
const project="oibsppyngtbfaitlxlvl",projectOrigin="https://"+project+".supabase.co";
const ownerId="11111111-1111-4111-8111-111111111111",runId="22222222-2222-4222-8222-222222222222";
const fence="33333333-3333-4333-8333-333333333333",revision="a".repeat(40),githubRun="123456";
const serviceKey="e30."+Buffer.from(JSON.stringify({role:"service_role",ref:project})).toString("base64url")+".sig";
const objects=["hoop-dm-media","hoopchat-group-private"].flatMap((bucket,b)=>
 ["linked","orphan"].map((kind,i)=>({bucket,kind,path:ownerId+"/synthetic"+(b*2+i),
 id:"44444444-4444-4444-8444-44444444444"+(b*2+i),version:"v1",ownerId,runId})));
const key=(bucket,path)=>JSON.stringify([bucket,path]);
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
function fixture({extraVersion=false,loseFence=false,loseDeleteResponse=false}={}){
 const live=new Map(objects.map(o=>[key(o.bucket,o.path),{...o}]));
 const calls=[];let closed=false;
 const fetchImpl=async(input,init={})=>{
  const u=new URL(typeof input==="string"?input:input.url??input);
  assert.equal(u.origin,projectOrigin);assert.equal(init.redirect,"error");assert.equal(init.cache,"no-store");
  const method=init.method??"GET";const body=init.body?JSON.parse(init.body):null;
  calls.push({path:u.pathname,method,body});
  if(u.pathname.startsWith("/rest/v1/rpc/")){
   const {p_action:a,p_bucket:bucket,p_path:path,p_id:id,p_version:version}=body;
   const o=objects.find(x=>x.bucket===bucket&&x.path===path);
   if(a==="consume")return response({project,ownerId,runId,fence,synthetic:true,exclusive:true,scope:"private-media-cleanup-only",spendLimit:0});
   if(a==="assert")return response({current:!loseFence,frozen:!loseFence,writersDrained:!loseFence,exclusive:!loseFence});
   if(a==="inventory")return response({complete:true,includesOrphans:true,ownerId,runId,objects});
   if(a==="read"||a==="prepare")return response(o??null);
   if(a==="absence")return response({absent:!live.has(key(bucket,path)),bucket,path,id,version,independent:true});
   if(a==="verify")return response({absent:live.size===0,includesOrphans:true,ownerId,runId});
   if(a==="close"){closed=true;return response({closed:true,retired:live.size===0});}
  }
  if(u.pathname.startsWith("/storage/v1/bucket/")){
   const bucket=u.pathname.split("/").at(-1);return response({id:bucket,public:false});
  }
  if(u.pathname.startsWith("/storage/v1/object/list-v2/")){
   const bucket=u.pathname.split("/").at(-1),o=live.get(key(bucket,body.prefix));
   const entry=o?{key:o.path,name:o.path,id:o.id,version:o.version,archived_at:null,is_delete_marker:false}:null;
   return response({hasNext:false,folders:[],objects:entry?(extraVersion?[entry,{...entry,version:"v0"}]:[entry]):[]});
  }
  if(u.pathname.startsWith("/storage/v1/object/info/")){
   const bucket=u.pathname.split("/")[5],path=decodeURIComponent(u.pathname.split("/").slice(6).join("/")),o=live.get(key(bucket,path));
   assert.equal(u.searchParams.get("versionId"),o.version);
   return response({id:o.id,name:o.path,bucket_id:bucket,version:o.version,archived_at:null,is_delete_marker:false});
  }
  if(method==="DELETE"&&u.pathname.startsWith("/storage/v1/object/")){
   const bucket=u.pathname.split("/").at(-1),o=live.get(key(bucket,body.prefixes[0].path));
   assert.deepEqual(body,{prefixes:[{path:o.path,versionId:o.version}]});
   live.delete(key(bucket,o.path));
   if(loseDeleteResponse)return response({message:"unavailable"},503);
   return response([{id:o.id,version:o.version,name:o.path}]);
  }
  throw Error("Unexpected mock request");
 };
 return {options:{projectOrigin,serviceKey,runId,fence,revision,githubRun,fetchImpl},calls,live,closed:()=>closed};
}
test("pinned SDK sends exact version deletes and closes the permit",async()=>{
 const f=fixture();
 assert.deepEqual(await runPrivateMediaQualification(f.options),{qualified:true,objects:4});
 assert.equal(f.closed(),true);
 assert.equal(f.calls.filter(x=>x.method==="DELETE").length,4);
 assert.equal(f.calls.at(-1).body.p_action,"close");
});
test("rejects mismatched project or credentials before any network",()=>{
 const f=fixture();
 for(const patch of [{projectOrigin:"https://production.supabase.co"},{serviceKey:"bad"},{revision:"bad"},{githubRun:"0"}]){
  assert.throws(()=>createPrivateMediaAdapter({...f.options,...patch}));
 }
 assert.equal(f.calls.length,0);
});
test("extra versions prevent deletion and close the grant",async()=>{
 const f=fixture({extraVersion:true});
 await assert.rejects(runPrivateMediaQualification(f.options));
 assert.equal(f.calls.filter(x=>x.method==="DELETE").length,0);assert.equal(f.closed(),true);
});
test("lost fence prevents deletion",async()=>{
 const f=fixture({loseFence:true});
 await assert.rejects(runPrivateMediaQualification(f.options));
 assert.equal(f.calls.filter(x=>x.method==="DELETE").length,0);assert.equal(f.closed(),true);
});
test("lost delete response closes without retrying the effect",async()=>{
 const f=fixture({loseDeleteResponse:true});
 await assert.rejects(runPrivateMediaQualification(f.options));
 assert.equal(f.calls.filter(x=>x.method==="DELETE").length,1);assert.equal(f.closed(),true);
});
