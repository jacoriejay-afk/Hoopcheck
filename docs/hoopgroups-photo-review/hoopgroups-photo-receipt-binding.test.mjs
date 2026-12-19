import assert from "node:assert/strict";
import {test} from "node:test";
import {createHash,createHmac} from "node:crypto";
import {checkPhotoReceipt} from "./hoopgroups-photo-receipt-binding.mjs";
const I=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const bytes=Buffer.from("Synthetic disposable photo bytes");
const workerKey=Buffer.alloc(40,5);
const now=Date.parse("2026-01-01T00:03:00.000Z");
const reservation={reservationId:I(1),requestId:I(2),actorId:I(3),spaceId:I(4),channelId:I(5),postId:I(6),objectId:I(7),objectVersion:"V_2",mime:"image/jpeg",byteCount:bytes.length,sha256:createHash("sha256").update(bytes).digest("hex"),policyVersion:"test_v1",reservedAt:"2026-01-01T00:00:00.000Z",expiresAt:"2026-01-01T00:15:00.000Z"};
function sealed(patch={}){
 const {reservedAt:_start,expiresAt:_end,...r}=reservation;
 const result={...r,purpose:"hoopgroups-photo-v1",verdict:"approved",reviewedAt:"2026-01-01T00:02:00.000Z",...patch};
 result.mac=createHmac("sha256",workerKey).update(JSON.stringify([result.purpose,result.reservationId,result.requestId,result.actorId,result.spaceId,result.channelId,result.postId,result.objectId,result.objectVersion,result.mime,result.byteCount,result.sha256,result.policyVersion,result.verdict,result.reviewedAt])).digest("hex");
 return result;
}
const run=(patch={})=>checkPhotoReceipt({reservation,receipt:sealed(),bytes,workerKey,now,...patch});
test("receipt binds worker-reviewed exact reserved photo byte copy with opaque-only result",()=>{
 assert.deepEqual(run(),{state:"bound_for_review",reservationId:reservation.reservationId});
 const other=Buffer.from(bytes);other[0]^=1;
 assert.throws(()=>run({bytes:other}),/unavailable/);
 assert.throws(()=>run({bytes:Buffer.alloc(4194305)}),/unavailable/);
});
test("approved signatures for another scope, author, request, object, format or policy never fit",()=>{
 for(const [key,value] of Object.entries({actorId:I(100),reservationId:I(100),requestId:I(100),spaceId:I(100),channelId:I(100),postId:I(100),objectId:I(100),objectVersion:"V_3",policyVersion:"test_v2",mime:"image/webp"}))
   assert.throws(()=>run({receipt:sealed({[key]:value})}),/unavailable/);
 assert.throws(()=>run({receipt:{...sealed(),mac:"f".repeat(64)}}),/unavailable/);
 assert.throws(()=>run({workerKey:Buffer.alloc(40,0)}),/unavailable/);
});
test("expiry, bad provenance, rejection, and extra URLs fail closed even with a valid synthetic signature",()=>{
 assert.throws(()=>run({now:Date.parse(reservation.expiresAt)}),/unavailable/);
 for(const patch of [{purpose:"fan-group-photo-v1"},{verdict:"rejected"},{reviewedAt:"2025-12-31T23:59:59Z"},{reviewedAt:"2026-01-01T00:17:00Z"},{url:"https://fixture.invalid/photo"},{objectVersion:"../private"}])
   assert.throws(()=>run({receipt:sealed(patch)}),/unavailable/);
});
test("a combined field name cannot replace independently owned receipt claims",()=>{
 const receipt=sealed();
 receipt["actorId,byteCount"]=[receipt.actorId,receipt.byteCount];
 delete receipt.actorId;
 delete receipt.byteCount;
 assert.throws(()=>run({receipt}),/unavailable/);
});
