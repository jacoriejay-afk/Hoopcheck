import {test} from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign,createHash} from "node:crypto";
import {verifyArenaEvidence,importApprovedArenaEvidence} from "./arena-attestation-import.mjs";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const observedAt="2026-12-05T12:00:00.000Z",now=Date.parse(observedAt)+1000;
const event={id:id(1),issuerId:id(2),userId:id(3),gameId:id(4),venueId:id(5),observedAt};
const keys=generateKeyPairSync("ed25519"),publicKey=keys.publicKey.export({type:"spki",format:"pem"});
function envelope(raw=Buffer.from(JSON.stringify(event))){
 return {raw,signature:sign(null,Buffer.concat([Buffer.from("HoopCheck Arena evidence v1\n"),raw]),keys.privateKey).toString("base64url"),issuerId:event.issuerId,publicKey,now,enabled:true};
}
test("trusted issuer signature and exact scope precede a parameterized pending-only import",async()=>{
 const options=envelope(),calls=[];
 const decoded=verifyArenaEvidence(options);
 assert.equal(decoded.digest,createHash("sha256").update(options.raw).digest("hex"));
 assert.deepEqual(await importApprovedArenaEvidence({...options,query:async(sql,args)=>{calls.push([sql,args]);return {rows:[{imported:true}]};}}),{state:"pending_review"});
 assert.equal(calls.length,1);assert.match(calls[0][0],/\$7::timestamptz/);
 assert.deepEqual(calls[0][1],[event.id,event.issuerId,event.userId,event.gameId,event.venueId,decoded.digest,observedAt]);
});
test("reject altered, noncanonical, foreign, future, unapproved and malformed evidence before database access",async()=>{
 const original=envelope();let calls=0;
 for(const opts of [{...original,enabled:false},{...original,issuerId:id(9)},{...original,now:now-2000},
 {...original,signature:"A".repeat(86)},{...original,raw:Buffer.from(JSON.stringify({...event,userId:id(9)}))},
 envelope(Buffer.from(JSON.stringify({...event,extra:true}))),envelope(Buffer.from(JSON.stringify({...event,observedAt:"2026-02-30T12:00:00.000Z"}))),
 envelope(Buffer.from(JSON.stringify(event).replace('"id":','"id":"'+id(9)+'","id":'))),
 envelope(Buffer.from(JSON.stringify(event,null,2)))]){
  await assert.rejects(importApprovedArenaEvidence({...opts,query:async()=>{calls++;return {rows:[{imported:true}]};}}));
 }
 assert.equal(calls,0);
});
test("ambiguous or denied imports never claim success or retry",async()=>{
 for(const result of [{rows:[{imported:false}]},{rows:[]},{rows:[{imported:true},{imported:true}]}]){
  let calls=0;await assert.rejects(importApprovedArenaEvidence({...envelope(),query:async()=>{calls++;return result;}}));assert.equal(calls,1);
 }
});
