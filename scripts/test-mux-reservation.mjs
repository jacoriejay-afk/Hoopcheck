import {test} from "node:test";
import assert from "node:assert/strict";
import {reserveMuxTestUpload} from "../lib/hoopreels/mux-reservation.mjs";
const ownerId="00000000-0000-4000-8000-000000000001",reservationId="00000000-0000-4000-8000-000000000011";
const env={HOOPREELS_MUX_TEST_INGEST_ENABLED:"true"};
function fixture({reserve=true,finish="issued",lost=false}={}){
 const calls=[],grant={uploadId:"upload_fixture_1",uploadUrl:"https://fixture.invalid/secret",expiresInSeconds:600};
 const options={env,ownerId,fixtureBytes:1024,approvedFixture:true,newId:()=>reservationId,
 admin:{async rpc(name,args){calls.push([name,args]);return {data:name==="reserve_hoopreels_test_ingest"?reserve:finish};}},
 providerFactory:()=>({async create(id){calls.push(["provider",id]);if(lost)throw Error("lost");return grant;}})};
 return {calls,options,grant};
}
test("durable owner-bound reservation precedes provider write and ACK precedes operator grant",async()=>{
 const f=fixture();
 assert.deepEqual(await reserveMuxTestUpload(f.options),{reservationId,...f.grant});
 assert.deepEqual(f.calls,[["reserve_hoopreels_test_ingest",{p_owner:ownerId,p_reservation:reservationId,p_size:1024}],["provider",reservationId],["finish_hoopreels_test_ingest",{p_owner:ownerId,p_reservation:reservationId,p_upload_id:f.grant.uploadId}]]);
 assert.ok(!JSON.stringify(f.calls).includes(f.grant.uploadUrl));
});
test("held or duplicate reservations never call Mux",async()=>{
 const f=fixture({reserve:false});await assert.rejects(reserveMuxTestUpload(f.options));assert.equal(f.calls.length,1);
 for(const patch of [{approvedFixture:false},{fixtureBytes:10485761},{env:{}},{ownerId:"bad"}]){
  const g=fixture();await assert.rejects(reserveMuxTestUpload({...g.options,...patch}));assert.deepEqual(g.calls,[]);
 }
});
test("uncertain POST is retained without retry; withheld or lost ACK cannot release a URL",async()=>{
 const f=fixture({lost:true});await assert.rejects(reserveMuxTestUpload(f.options));
 assert.equal(f.calls.filter(x=>x[0]==="provider").length,1);
 assert.equal(f.calls.at(-1)[1].p_upload_id,null);
 for(const finish of ["withheld",null]){
  const g=fixture({finish});await assert.rejects(reserveMuxTestUpload(g.options));assert.equal(g.calls.filter(x=>x[0]==="provider").length,1);
 }
});
