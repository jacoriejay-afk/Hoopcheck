import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { processVerificationReservation } from "./verification-video-processing.mjs";
const id="33333333-3333-4333-8333-333333333333",owner="11111111-1111-4111-8111-111111111111",request="22222222-2222-4222-8222-222222222222";
const bytes=Buffer.from("synthetic fixture only"), hash=createHash("sha256").update(bytes).digest("hex"), path=owner+"/"+id+".mp4";
function fixture(options={}) {
 const calls={upload:0,finish:0,read:0};let check=0;
 const row={id,owner_id:owner,request_id:request,object_path:options.badPath?"foreign":path,content_type:"video/mp4",declared_size:bytes.length,reserved_until:new Date(Date.now()+60000).toISOString()};
 const admin={
  from(name){assert.equal(name,"native2_verification_staging_reservations");return {select(){return this;},eq(k,v){assert.equal(k,"id");assert.equal(v,id);return this;},async maybeSingle(){return {data:row};}};},
  async rpc(name,args){if(name==="native2_verification_processing_allowed"){check++;return {data:!(options.revoke && check===2)};}
   assert.equal(name,"finalize_native2_verification_staging");assert.equal(args.p_sha256,hash);assert.equal(args.p_reservation,id);calls.finish++;return {data:options.commitDenied?null:id};},
  storage:{from(bucket){return {async download(p){assert.equal(p,path);calls.read++;return {data:new Blob([bucket==="native2-verification-videos"&&options.badReadback?Buffer.alloc(bytes.length):bytes])};},
  async upload(p,b,opts){assert.equal(bucket,"native2-verification-videos");assert.equal(p,path);assert.deepEqual(b,bytes);assert.equal(opts.upsert,false);calls.upload++;return options.retry?{error:Error("exists")}:{data:{path}};}};}}
 };
 return {calls,params:{admin,reservationId:id,enabled:!options.disabled,
  validateInSandbox:async()=>({sha256:options.badHash?"bad":hash,size:bytes.length,contentType:"video/mp4",durationSeconds:1,width:64,height:64}),
  screenInSandbox:async()=>({cleared:!options.unsafe,sha256:hash})}};
}
test("only identical validated and screened bytes become pending reviewer evidence",async()=>{
 for(const retry of [false,true]){const f=fixture({retry});assert.deepEqual(await processVerificationReservation(f.params),{state:"pending_review",assetId:id});assert.equal(f.calls.finish,1);assert.equal(f.calls.upload,1);}
});
test("disabled, unsafe, foreign path, digest mismatch and revoked state do not finalize",async()=>{
 for(const opt of [{disabled:true},{unsafe:true},{badPath:true},{badHash:true},{revoke:true},{badReadback:true}]){
  const f=fixture(opt);await assert.rejects(processVerificationReservation(f.params),/unavailable/);assert.equal(f.calls.finish,0);
  if(!opt.badReadback)assert.equal(f.calls.upload,0);
 }
});
test("database denial does not report approval or delete potentially committed evidence",async()=>{
 const f=fixture({commitDenied:true});await assert.rejects(processVerificationReservation(f.params),/unavailable/);assert.equal(f.calls.finish,1);
});
