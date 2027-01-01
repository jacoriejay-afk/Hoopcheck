import test from "node:test";
import assert from "node:assert/strict";
import {verifyOperator} from "./operator-admission.mjs";
const id="11111111-1111-4111-8111-111111111111";
const token="abc.def.ghi";
function fixture() {
  const claims={sub:id,role:"authenticated",aal:"aal2",session_id:id,exp:2000,
    amr:[{method:"password",timestamp:999}]};
  const calls=[];
  const client={auth:{
    getUser:async t=>({data:{user:{id,email_confirmed_at:"verified"}},error:null}),
    getClaims:async t=>({data:{claims},error:null})
  },rpc:name=>({setHeader:async (h,v)=>{calls.push({name,h,v});return {data:true,error:null}}})};
  return {claims,client,calls};
}
test("binds staff, owner and active checks to the verified bearer",async()=>{
  const f=fixture();assert.deepEqual(await verifyOperator(f.client,token,()=>1000000),
    {operatorId:id,sessionId:id});
  assert.equal(f.calls.length,3);
  assert.ok(f.calls.every(c=>c.h==="Authorization"&&c.v==="Bearer "+token));
});
test("rejects stale, mismatched and insufficient claims",async()=>{
  for(const patch of [{aal:"aal1"},{sub:"other"},{exp:999},{client_id:"app"},
    {amr:[{method:"password",timestamp:600}]}]){
    const f=fixture();Object.assign(f.claims,patch);
    await assert.rejects(verifyOperator(f.client,token,()=>1000000));
    assert.equal(f.calls.length,0);
  }
});
test("rejects missing owner authorization and invalid tokens",async()=>{
  const f=fixture();f.client.rpc=name=>({setHeader:async()=>({data:name!=="is_approved_claim_owner",error:null})});
  await assert.rejects(verifyOperator(f.client,token,()=>1000000));
  await assert.rejects(verifyOperator(f.client,"bad",()=>1000000));
});
