import {test} from "node:test";
import assert from "node:assert/strict";
import {reserveMuxTestUpload,ingestApprovedMuxFixture} from "../lib/hoopreels/mux-reservation.mjs";
import {createHash} from "node:crypto";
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

test("reviewed fixture bytes reach direct transfer only after durable issuance, without URL disclosure",async()=>{
 const f=fixture(),bytes=Buffer.from("000000006674797069736f6d","hex");
 const config={...env,HOOPREELS_MUX_APPROVED_FIXTURE_SHA256:createHash("sha256").update(bytes).digest("hex")};
 const providerFactory=()=>({async create(id){f.calls.push(["provider",id]);return f.grant;},
  async transferFixture(grant,fixtureBytes){f.calls.push(["transfer",fixtureBytes.length]);assert.deepEqual(fixtureBytes,bytes);assert.equal(grant.uploadId,f.grant.uploadId);return {state:"transfer_acknowledged"};}});
 const result=await ingestApprovedMuxFixture({...f.options,env:config,bytes,providerFactory});
 assert.deepEqual(result,{state:"transfer_acknowledged",reservationId,uploadId:f.grant.uploadId});
 assert.deepEqual(f.calls.map(x=>x[0]),["reserve_hoopreels_test_ingest","provider","finish_hoopreels_test_ingest","transfer"]);
 assert.equal(f.calls[0][1].p_size,bytes.length);assert.ok(!JSON.stringify(result).includes(f.grant.uploadUrl));
});
test("mismatched bytes and withheld grants fail before upload; uncertain PUT is never replayed",async()=>{
 const bytes=Buffer.from("000000006674797069736f6d","hex"),config={...env,HOOPREELS_MUX_APPROVED_FIXTURE_SHA256:createHash("sha256").update(bytes).digest("hex")};
 let transfers=0;
 const f=fixture(),factory=()=>({async create(){return f.grant;},async transferFixture(){transfers++;throw Error("lost");}});
 const opts={...f.options,env:config,bytes,providerFactory:factory};
 await assert.rejects(ingestApprovedMuxFixture({...opts,bytes:Buffer.alloc(12)}));assert.equal(f.calls.length,0);
 const g=fixture({finish:"withheld"});
 await assert.rejects(ingestApprovedMuxFixture({...opts,admin:g.options.admin}));assert.equal(transfers,0);
 assert.deepEqual(await ingestApprovedMuxFixture(opts),{state:"requires_reconciliation",reservationId,uploadId:f.grant.uploadId});
 assert.equal(transfers,1);
});
