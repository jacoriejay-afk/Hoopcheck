import test from "node:test";
import assert from "node:assert/strict";
import {qualify} from "./runner.mjs";
const ownerId="11111111-1111-4111-8111-111111111111";
const runId="22222222-2222-4222-8222-222222222222";
const fence="33333333-3333-4333-8333-333333333333";
function fixture() {
  const objects=["hoop-dm-media","hoopchat-group-private"].flatMap((bucket,b)=>
    ["attached","orphan"].map((fixtureKind,i)=>({bucket,fixtureKind,ownerId,runId,
      id:"44444444-4444-4444-8444-44444444444"+(b*2+i),
      path:ownerId+"/synthetic-"+(b*2+i),version:"v1"})));
  const key=o=>o.bucket+":"+o.path;
  const live=new Map(objects.map(o=>[key(o),{...o}]));
  let effects=0;
  const adapter={
    consumePermit:async()=>({project:"oibsppyngtbfaitlxlvl",ownerId,runId,fence,
      synthetic:true,exclusive:true,scope:"private-media-cleanup-only",spendLimit:0}),
    assertFence:async()=>({current:true,frozen:true,writersDrained:true,exclusive:true}),
    inventory:async()=>({complete:true,includesOrphans:true,runId,ownerId,objects}),
    readIdentity:async(_,bucket,path)=>live.get(bucket+":"+path),
    removeExact:async(_,o)=>{
      assert.deepEqual(live.get(key(o)),o);live.delete(key(o));effects++;
      return {removed:true,id:o.id,version:o.version};
    },
    independentAbsence:async(_,o)=>({...o,absent:!live.has(key(o)),independent:true}),
    verifyInventoryAbsent:async()=>({absent:live.size===0,includesOrphans:true,runId,ownerId})
  };
  return {adapter,objects,live,effects:()=>effects};
}
test("covers one linked attachment and one orphan in each bucket",async()=>{
  const f=fixture();assert.deepEqual(await qualify(f.adapter),{qualified:true,objects:4});
  assert.equal(f.effects(),4);
});
test("rejects missing or duplicated fixture classes before any effect",async()=>{
  for(const mutate of [f=>f.objects.pop(),f=>f.objects[0].fixtureKind="orphan",
    f=>delete f.objects[1].fixtureKind,f=>f.objects[3].fixtureKind="attached"]){
    const f=fixture();mutate(f);await assert.rejects(qualify(f.adapter));assert.equal(f.effects(),0);
  }
});
test("rejects production, nonzero spending and foreign inventory",async()=>{
  for(const patch of [{project:"ucbdceaieyenljcwlhnj"},{spendLimit:1},{synthetic:false}]){
    const f=fixture(),original=f.adapter.consumePermit;
    f.adapter.consumePermit=async()=>({...await original(),...patch});
    await assert.rejects(qualify(f.adapter));assert.equal(f.effects(),0);
  }
  for(const mutate of [f=>f.adapter.inventory=async()=>({complete:true,includesOrphans:false,runId,ownerId,objects:f.objects}),
    f=>f.objects[1].ownerId="foreign",f=>f.objects[1].runId="foreign"]){
    const f=fixture();mutate(f);await assert.rejects(qualify(f.adapter));assert.equal(f.effects(),0);
  }
});
test("rejects changed identity before any deletion",async()=>{
  const f=fixture();f.live.get(f.objects[3].bucket+":"+f.objects[3].path).version="v2";
  await assert.rejects(qualify(f.adapter));assert.equal(f.effects(),0);
});
test("rejects lost fence and non-independent absence",async()=>{
  const f=fixture();f.adapter.assertFence=async()=>({current:false});
  await assert.rejects(qualify(f.adapter));assert.equal(f.effects(),0);
  const g=fixture();g.adapter.independentAbsence=async()=>({absent:true,independent:false});
  await assert.rejects(qualify(g.adapter));assert.equal(g.effects(),1);
});
test("rejects duplicate paths and mismatched removal receipts",async()=>{
  const f=fixture();f.objects[1]=f.objects[0];
  await assert.rejects(qualify(f.adapter));assert.equal(f.effects(),0);
  const g=fixture();g.adapter.removeExact=async()=>({removed:true,id:"wrong",version:"v1"});
  await assert.rejects(qualify(g.adapter));
});
