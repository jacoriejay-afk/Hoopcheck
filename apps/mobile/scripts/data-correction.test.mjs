import test from "node:test";
import assert from "node:assert/strict";
import {correctionTicket,correctionSubject,correctionRecordFromPath,correctionRecordFromQuery,correctionSupportPath,parseCorrectionForReview,confirmSupportReviewReadback} from "../src/native/dataCorrection.ts";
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

test("support submission requires an owner-bound database receipt and allows same-user token rotation",async()=>{
 const {submitOwnedSupportTicket}=await import("../src/native/dataCorrection.ts");
 const owner="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",id="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",ticket=correctionTicket(base);
 let reads=0,writes=0;
 const result=await submitOwnedSupportTicket(owner,ticket,async()=>({data:{session:{user:{id:owner},access_token:"token-"+ ++reads}},error:null}),async(row,token,signal)=>{
  writes++;assert.deepEqual(row,{...ticket,requester_id:owner});assert.equal(token,"token-1");assert.equal(signal.aborted,false);return {data:{id,requester_id:owner},error:null};
 },()=>true);
 assert.equal(result,id);assert.equal(writes,1);assert.equal(reads,2);
});
test("support submission rejects foreign or missing receipts, denied requests and stale sessions without retry",async()=>{
 const {submitOwnedSupportTicket}=await import("../src/native/dataCorrection.ts");
 const owner="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",other="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",id="cccccccc-cccc-4ccc-8ccc-cccccccccccc",ticket=correctionTicket(base);
 const session=user=>({data:{session:{user:{id:user},access_token:"token"}},error:null});
 let count=0;
 for(const result of [{data:null,error:null},{data:[{id,requester_id:owner}],error:null},{data:{id,requester_id:other},error:null},{data:{id:"invalid",requester_id:owner},error:null},{data:{id,requester_id:owner},error:{message:"denied"}}]){
  await assert.rejects(submitOwnedSupportTicket(owner,ticket,async()=>session(owner),async()=>{count++;return result},()=>true));
 }
 assert.equal(count,5);
 await assert.rejects(submitOwnedSupportTicket(owner,ticket,async()=>session(other),async()=>{throw Error("must not write")},()=>true),/Session changed/);
 let reads=0;
 await assert.rejects(submitOwnedSupportTicket(owner,ticket,async()=>session(++reads===1?owner:other),async()=>({data:{id,requester_id:owner},error:null}),()=>true),/Session changed/);
 let active=true;
 await assert.rejects(submitOwnedSupportTicket(owner,ticket,async()=>session(owner),async()=>{active=false;return {data:{id,requester_id:owner},error:null}},()=>active),/could not be confirmed/);
});
test("aborted support insert is uncertain and not retried, even if it later returns a receipt",async()=>{
 const {submitOwnedSupportTicket}=await import("../src/native/dataCorrection.ts");
 const owner="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",ticket=correctionTicket(base);
 let writes=0;
 await assert.rejects(submitOwnedSupportTicket(owner,ticket,async()=>({data:{session:{user:{id:owner},access_token:"token"}},error:null}),async(row,token,signal)=>{
  writes++;await new Promise(resolve=>signal.addEventListener("abort",resolve,{once:true}));return {data:{id:"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",requester_id:owner},error:null};
 },()=>true,5),/could not be confirmed/);
 assert.equal(writes,1);
});

test("staff review preserves all four directory identities and rejects ambiguous or forged correction text",()=>{
 const id=base.entityId.toLowerCase();
 for(const kind of ["teams","womens","leagues","womens/leagues"]){
  const ticket=correctionTicket({...base,kind});
  const parsed=parseCorrectionForReview(ticket);
  assert.equal(parsed.path,"/"+kind+"/"+id);
  assert.equal(parsed.proposed,base.correction);
  assert.equal(parsed.source,base.source);
  assert.equal(parseCorrectionForReview({...ticket,category:"general"}),null);
  assert.equal(parseCorrectionForReview({...ticket,description:ticket.description.replace("hoopcheck.online","untrusted.invalid")}),null);
  assert.equal(parseCorrectionForReview({...ticket,description:ticket.description.replace("Public evidence:","Public evidence: https://example.invalid/fake\nPublic evidence:")}),null);
 }
 assert.equal(parseCorrectionForReview(correctionTicket({...base,source:""})).source,"");
});
test("staff resolution requires exact persisted ticket and expected status",()=>{
 const id=base.entityId.toLowerCase();
 assert.equal(confirmSupportReviewReadback({id,status:"resolved"},id,"resolved"),true);
 for(const row of [null,[],[{id,status:"resolved"}],{id:"foreign",status:"resolved"},{id,status:"open"},{id,status:"closed"}])assert.equal(confirmSupportReviewReadback(row,id,"resolved"),false);
 assert.equal(confirmSupportReviewReadback({id,status:"open"},id,"open"),false);
});


test("staff can reject missing evidence without enabling unsupported or unverified corrections",async()=>{
 const {directoryCorrectionCapabilities}=await import("../src/native/dataCorrection.ts");
 for(const kind of ["teams","womens","leagues","womens/leagues"]){
  for(const field of ["name","league","country","city","season","logo","schedule","other"]){
   const supported=["teams","womens"].includes(kind)?["name","league","country","city","logo"].includes(field):kind==="leagues"?["name","country","logo","season"].includes(field):["name","country"].includes(field);
   for(const source of ["",base.source]){
    const parsed=parseCorrectionForReview(correctionTicket({...base,kind,field,source}));
    assert.deepEqual(directoryCorrectionCapabilities(parsed),{canReview:supported,canApply:supported&&Boolean(source)});
   }
  }
 }
 const {readFileSync}=await import("node:fs");
 const web=readFileSync(new URL("../../../components/DirectoryCorrectionApproval.tsx",import.meta.url),"utf8");
 assert.match(web,/!capabilities\.canReview/);
 assert.match(web,/action==="apply"&&\(!capabilities\.canApply/);
 assert.match(web,/!capabilities\.canApply\?<p/);
 assert.match(web,/Reject request and record reason/);
});

test("member correction history is owner-bound, paginated and never equates ticket closure with a verified directory edit",async()=>{
 const {ownedCorrectionPage,correctionTrackingRecord,correctionTrackingStatus,correctionHistoryPageSize}=await import("../src/native/dataCorrection.ts");
 const owner=base.entityId.toLowerCase(),id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
 const row=n=>({...correctionTicket(base),id:id(n),requester_id:owner,status:"open",created_at:"2026-12-12T00:00:00Z"});
 const rows=Array.from({length:51},(_,i)=>row(i+1));const page=ownedCorrectionPage(rows,owner);
 assert.equal(page.rows.length,correctionHistoryPageSize);assert.equal(page.more,true);assert.equal(ownedCorrectionPage([row(1)],owner).more,false);
 for(const invalid of [[row(1),row(1)],[{...row(1),requester_id:id(100)}],[{...row(1),category:"general"}],[{...row(1),status:"applied"}],Array.from({length:52},(_,i)=>row(i+1))])assert.equal(ownedCorrectionPage(invalid,owner),null);
 assert.deepEqual(correctionTrackingRecord(row(1)),{kind:"teams",entityId:owner,field:"name",path:"/teams/"+owner});
 assert.equal(correctionTrackingRecord({...row(1),description:"unstructured"}),null);
 assert.match(correctionTrackingStatus("resolved"),/directory change not confirmed/);assert.match(correctionTrackingStatus("closed"),/directory change not confirmed/);
});
