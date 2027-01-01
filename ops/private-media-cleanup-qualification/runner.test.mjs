import test from "node:test";
import assert from "node:assert/strict";
import {qualify} from "./runner.mjs";
const ownerId="11111111-1111-4111-8111-111111111111";
const runId="22222222-2222-4222-8222-222222222222";
const fence="33333333-3333-4333-8333-333333333333";
function fixture(){
 const objects=["hoop-dm-media","hoopchat-group-private"].flatMap((bucket,b)=>
  ["linked","orphan"].map((kind,i)=>({bucket,kind,ownerId,runId,
   id:"44444444-4444-4444-8444-44444444444"+(b*2+i),
   path:ownerId+"/synthetic-"+(b*2+i),version:"v1"})));
 const key=(b,p)=>JSON.stringify([b,p]);
 const live=new Map(objects.map(o=>[key(o.bucket,o.path),{...o}]));
 let effects=0;
 const adapter={
  consumePermit:async()=>({project:"oibsppyngtbfaitlxlvl",ownerId,runId,fence,
   synthetic:true,exclusive:true,scope:"private-media-cleanup-only",spendLimit:0}),
  assertFence:async()=>({current:true,frozen:true,writersDrained:true,exclusive:true}),
  inventory:async()=>({complete:true,includesOrphans:true,runId,ownerId,objects}),
  readIdentity:async(_,b,p)=>live.get(key(b,p)),
  removeExact:async(_,o)=>{assert.deepEqual(live.get(key(o.bucket,o.path)),o);
   live.delete(key(o.bucket,o.path));effects++;return {removed:true,id:o.id,version:o.version};},
  independentAbsence:async(_,o)=>({...o,absent:!live.has(key(o.bucket,o.path)),independent:true}),
  verifyInventoryAbsent:async()=>({absent:live.size===0,includesOrphans:true,runId,ownerId})
 };
 return {adapter,objects,live,effects:()=>effects};
}
test("requires linked and orphan objects in each bucket",async()=>{
 const f=fixture();assert.deepEqual(await qualify(f.adapter),{qualified:true,objects:4});assert.equal(f.effects(),4);
});
test("rejects missing, duplicate, unverified or orphan-only fixtures before effects",async()=>{
 for(const mutate of [f=>f.objects.pop(),f=>f.objects[0].kind="orphan",
  f=>f.objects[2].kind="unverified",f=>f.objects[3].path=f.objects[2].path,
  f=>f.objects[1].ownerId="foreign",f=>f.objects[1].runId="foreign",
  f=>f.adapter.inventory=async()=>({complete:true,includesOrphans:false,runId,ownerId,objects:f.objects})]){
  const f=fixture();mutate(f);await assert.rejects(qualify(f.adapter));assert.equal(f.effects(),0);
 }
});
test("rejects production, spending, changed identities and lost fences",async()=>{
 for(const patch of [{project:"production"},{spendLimit:1},{synthetic:false}]){
  const f=fixture(),orig=f.adapter.consumePermit;
  f.adapter.consumePermit=async()=>({...await orig(),...patch});
  await assert.rejects(qualify(f.adapter));assert.equal(f.effects(),0);
 }
 const f=fixture();[...f.live.values()][0].version="v2";
 await assert.rejects(qualify(f.adapter));assert.equal(f.effects(),0);
 const g=fixture();g.adapter.assertFence=async()=>({current:false});
 await assert.rejects(qualify(g.adapter));assert.equal(g.effects(),0);
});
test("rejects non-independent absence and mismatched receipts",async()=>{
 const f=fixture();f.adapter.independentAbsence=async()=>({absent:true,independent:false});
 await assert.rejects(qualify(f.adapter));assert.equal(f.effects(),1);
 const g=fixture();g.adapter.removeExact=async()=>({removed:true,id:"wrong",version:"v1"});
 await assert.rejects(qualify(g.adapter));
});
