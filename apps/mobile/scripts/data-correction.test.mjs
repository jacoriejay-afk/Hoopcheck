import test from "node:test";
import assert from "node:assert/strict";
import {correctionTicket,correctionSubject,correctionRecordFromPath,correctionRecordFromQuery,correctionSupportPath} from "../src/native/dataCorrection.ts";
const base={kind:"teams",entityId:"AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA",field:"name",correction:"Official club name is Example Club.",source:"https://example.invalid/club"};
test("correction ticket uses existing private queue and canonical record URL",()=>{
 const ticket=correctionTicket(base);assert.equal(ticket.subject,correctionSubject);assert.equal(ticket.category,"team_request");assert.equal(ticket.priority,"normal");assert.match(ticket.description,/https:\/\/hoopcheck\.online\/teams\/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/);assert.match(ticket.description,/https:\/\/example\.invalid\/club/);
});
test("invalid records, short descriptions, secret URLs and unsupported fields are rejected",()=>{
 for(const x of [{kind:"../account"},{entityId:"bad"},{field:"password"},{correction:"bad"},{source:"http://example.invalid"},{source:"https://a:b@example.invalid"},{source:"https://example.invalid/path?token=abc"},{source:"https://example.invalid/#private"}])assert.equal(correctionTicket({...base,...x}),null);
 assert.match(correctionTicket({...base,source:""}).description,/Not supplied/);
});

test("directory profile correction links preserve exact namespace and public ID",()=>{
 const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
 for(const kind of ["teams","womens","leagues","womens/leagues"]){
  const record=correctionRecordFromPath("/"+kind+"/"+id);
  assert.deepEqual(record,{kind,entityId:id});
  const url=new URL(correctionSupportPath(record,true),"https://hoopcheck.online");
  assert.deepEqual(correctionRecordFromQuery(url.searchParams),record);
 }
 assert.equal(correctionRecordFromPath("/teams/"+id+"?secret=abc"),null);
 assert.equal(correctionRecordFromPath("/players/"+id),null);
 assert.equal(correctionRecordFromQuery(new URLSearchParams("correctionKind=teams&correctionKind=womens&correctionId="+id)),null);
});
test("native correction destination retains the record across sign-in without arbitrary parameters",async()=>{
 const {nativeDestination}=await import("../src/native/deepLinks.ts");
 const {rememberDestination,takeDestination}=await import("../src/native/pendingDestination.ts");
 const id="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
 const url="/support?correctionKind=womens%2Fleagues&correctionId="+id+"&private=discard";
 const result=nativeDestination(url);
 assert.equal(result,"/account/support?correctionKind=womens%2Fleagues&correctionId="+id);
 rememberDestination(result);
 assert.equal(takeDestination(),result);
});
