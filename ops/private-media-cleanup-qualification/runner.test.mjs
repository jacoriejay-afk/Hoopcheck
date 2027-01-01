import test from "node:test";
import assert from "node:assert/strict";
import {qualify} from "./runner.mjs";
const ownerId="11111111-1111-4111-8111-111111111111";
const runId="22222222-2222-4222-8222-222222222222";
const fence="33333333-3333-4333-8333-333333333333";
function fixture() {
  const objects=["hoop-dm-media","hoopchat-group-private"].map((bucket,i)=>({
    bucket,ownerId,runId,id:`44444444-4444-4444-8444-44444444444${i}`,
    path:`${ownerId}/synthetic-${i}`,version:"v1"}));
  const live=new Map(objects.map(o=>[o.bucket,{...o}]));
  let effects=0;
  const adapter={
    consumePermit:async()=>({project:"oibsppyngtbfaitlxlvl",ownerId,runId,fence,
      synthetic:true,exclusive:true,scope:"private-media-cleanup-only",spendLimit:0}),
    assertFence:async()=>({current:true,frozen:true,writersDrained:true,exclusive:true}),
    inventory:async()=>({complete:true,includesOrphans:true,runId,ownerId,objects}),
    readIdentity:async(_,bucket)=>live.get(bucket),
    removeExact:async(_,o)=>{
      const current=live.get(o.bucket);
      assert.deepEqual(current,o);
      live.delete(o.bucket); effects++;
      return {removed:true,id:o.id,version:o.version};
    },
    independentAbsence:async(_,o)=>({...o,absent:!live.has(o.bucket),independent:true}),
    verifyInventoryAbsent:async()=>({absent:live.size===0,includesOrphans:true,runId,ownerId})
  };
  return {adapter,objects,live,effects:()=>effects};
}
test("covers both buckets including inventory-only orphan",async()=>{
  const f=fixture(); assert.deepEqual(await qualify(f.adapter),{qualified:true,objects:2});
  assert.equal(f.effects(),2);
});
test("rejects production or nonzero spending before effects",async()=>{
  for(const patch of [{project:"ucbdceaieyenljcwlhnj"},{spendLimit:1},{synthetic:false}]){
    const f=fixture(), original=f.adapter.consumePermit;
    f.adapter.consumePermit=async()=>({...await original(),...patch});
    await assert.rejects(qualify(f.adapter)); assert.equal(f.effects(),0);
  }
});
test("rejects incomplete orphan inventory and foreign owner",async()=>{
  for(const mutate of [f=>{f.adapter.inventory=async()=>({complete:true,includesOrphans:false,runId,ownerId,objects:f.objects})},
    f=>{f.objects[1].ownerId="foreign"}, f=>{f.objects[1].runId="foreign"}]){
    const f=fixture(); mutate(f); await assert.rejects(qualify(f.adapter)); assert.equal(f.effects(),0);
  }
});
test("rejects changed identity before any deletion",async()=>{
  const f=fixture(); f.live.get("hoopchat-group-private").version="v2";
  await assert.rejects(qualify(f.adapter)); assert.equal(f.effects(),0);
});
test("rejects lost fence and non-independent absence",async()=>{
  const f=fixture(); f.adapter.assertFence=async()=>({current:false});
  await assert.rejects(qualify(f.adapter)); assert.equal(f.effects(),0);
  const g=fixture(); g.adapter.independentAbsence=async()=>({absent:true,independent:false});
  await assert.rejects(qualify(g.adapter)); assert.equal(g.effects(),1);
});
test("rejects duplicate paths and mismatched removal receipts",async()=>{
  const f=fixture(); f.objects.push(f.objects[0]);
  await assert.rejects(qualify(f.adapter)); assert.equal(f.effects(),0);
  const g=fixture(); g.adapter.removeExact=async()=>({removed:true,id:"wrong",version:"v1"});
  await assert.rejects(qualify(g.adapter));
});
