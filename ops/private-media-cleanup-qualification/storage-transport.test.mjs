import test from "node:test";
import assert from "node:assert/strict";
import {createStorageTransport} from "./storage-transport.mjs";
const id="11111111-1111-4111-8111-111111111111";
const runId="22222222-2222-4222-8222-222222222222";
const fence="33333333-3333-4333-8333-333333333333";
const project="oibsppyngtbfaitlxlvl";
const key="a."+Buffer.from(JSON.stringify({ref:project,role:"service_role",exp:Math.floor(Date.now()/1000)+300})).toString("base64url")+".b";
const object={id,runId,ownerId:id,bucket:"hoop-dm-media",path:"synthetic/object.png",version:"v1"};
const binding={project,runId,ownerId:id,fence};
function fixture() {
  const calls=[];
  const transport=createStorageTransport({serviceKey:key,
    assertFence:async()=>({current:true,frozen:true,writersDrained:true,exclusive:true,objectId:id,version:"v1"}),
    fetchImpl:async(url,init)=>{
      calls.push({url,method:init.method,redirect:init.redirect});
      const body={id,name:object.path,bucket_id:object.bucket,version:"v1",
        owner_id:id,archived_at:null,is_delete_marker:false};
      const response=new Response(init.method==="GET"?JSON.stringify(body):null,
        {status:200,headers:{"content-type":"application/json"}});
      Object.defineProperty(response,"url",{value:url});return response;
    }});
  return {transport,calls};
}
test("uses version-specific requests and rechecks before delete",async()=>{
  const f=fixture();assert.deepEqual(await f.transport.removeExact(binding,object),{removed:true,id,version:"v1"});
  assert.deepEqual(f.calls.map(c=>c.method),["GET","DELETE"]);
  assert.ok(f.calls.every(c=>new URL(c.url).searchParams.get("versionId")==="v1"&&c.redirect==="error"));
});
test("rejects foreign project, unsafe paths and unbound runs before HTTP",async()=>{
  for(const [b,o] of [[{...binding,project:"production"},object],[binding,{...object,path:"../x"}],
    [binding,{...object,runId:undefined}],[binding,{...object,bucket:"other"}],[binding,{...object,version:""}]]){
    const f=fixture();await assert.rejects(f.transport.removeExact(b,o));assert.equal(f.calls.length,0);
  }
});
test("denies wrong metadata and does not fall back to path deletion",async()=>{
  const calls=[];
  const t=createStorageTransport({serviceKey:key,
    assertFence:async()=>({current:true,frozen:true,writersDrained:true,exclusive:true,objectId:id,version:"v1"}),
    fetchImpl:async(url,init)=>{
      calls.push(init.method);const r=new Response(JSON.stringify({id:"wrong"}),
        {status:200,headers:{"content-type":"application/json"}});
      Object.defineProperty(r,"url",{value:url});return r;
    }});
  await assert.rejects(t.removeExact(binding,object));assert.deepEqual(calls,["GET"]);
});
test("requires current fence and a Test service credential",async()=>{
  assert.throws(()=>createStorageTransport({serviceKey:"invalid",fetchImpl:fetch,assertFence:async()=>({})}));
  const t=createStorageTransport({serviceKey:key,fetchImpl:async()=>{throw Error("unexpected")},
    assertFence:async()=>({current:false})});
  await assert.rejects(t.removeExact(binding,object));
});
