import assert from "node:assert/strict";
import test from "node:test";
import {evaluateSeatView} from "./contract.mjs";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const image="a".repeat(64);
const fixture=()=>({
 entry:{publicId:id(1),ownerId:id(2),attendanceId:id(3),venueId:id(4),sectionId:id(5),state:"published",withdrawnAt:null,publicAccessCurrent:true,derivativeDigest:image},
 attendance:{id:id(3),ownerId:id(2),venueId:id(4),proof:"venue_attestation",status:"confirmed",current:true,gps:"PRIVATE",gameId:id(6),observedAt:"PRIVATE"},
 venue:{id:id(4),name:"Synthetic Arena", current:true,publicDirectoryVerified:true,address:"PRIVATE"},
 section:{id:id(5),venueId:id(4),publicLabel:"Section A",current:true,canonicalSectionVerified:true,seat:"PRIVATE"},
 publicConsent:{purpose:"public_seat_view_v1",ownerId:id(2),publicId:id(1),venueId:id(4),sectionId:id(5),derivativeDigest:image,explicit:true,rightsAttested:true,revokedAt:null},
 derivative:{digest:image,variant:"clean_still_jpeg",metadataStripped:true,redecodedVerified:true,originalPrivate:true,originalUrl:"PRIVATE"},
 moderation:{derivativeDigest:image,publicId:id(1),current:true,decision:"approved"},
 privacy:{derivativeDigest:image,publicId:id(1),current:true,decision:"approved",scope:"seat_view_visual_privacy_v1",clearedSensitivePixels:true,reviewerNotes:"PRIVATE"},
});
test("only public listing ID, verified venue name and canonical section label are projected",()=>{
 assert.deepEqual(evaluateSeatView(fixture()),{id:id(1),venueName:"Synthetic Arena",sectionLabel:"Section A"});
});
test("every trust input is required and a post/request body is not enough",()=>{
 for (const key of Object.keys(fixture())){const f=fixture();delete f[key];assert.equal(evaluateSeatView(f),null,key);}
});
test("attendance/ownership/venue and canonical section mismatches are held",()=>{
 for(const [key,field,val] of [
  ["attendance","proof","self_report"],["attendance","status","pending"],["attendance","current",false],
  ["attendance","ownerId",id(10)],["attendance","venueId",id(10)],["venue","current",false],
  ["section","canonicalSectionVerified",false],["section","venueId",id(10)],["section","publicLabel","A\n123"]
 ]){const f=fixture();f[key][field]=val;assert.equal(evaluateSeatView(f),null,field);}
});
test("exact explicit rights/consent, clean derivative, separate image/privacy review and revocation are fail-closed",()=>{
 for(const [key,field,val] of [
  ["publicConsent","purpose","arena_checkin"],["publicConsent","explicit",false],["publicConsent","rightsAttested",false],
  ["publicConsent","venueId",id(10)],["publicConsent","sectionId",id(10)],["publicConsent","derivativeDigest","b".repeat(64)],
  ["publicConsent","revokedAt","now"],["entry","withdrawnAt","now"],["entry","publicAccessCurrent",false],
  ["derivative","metadataStripped",false],["derivative","redecodedVerified",false],["derivative","originalPrivate",false],["derivative","variant","original"],
  ["moderation","decision","pending"],["moderation","current",false],["moderation","derivativeDigest","c".repeat(64)],
  ["privacy","clearedSensitivePixels",false],["privacy","scope","general_image"],["privacy","publicId",id(10)]
 ]){const f=fixture();f[key][field]=val;assert.equal(evaluateSeatView(f),null,field);}
});
