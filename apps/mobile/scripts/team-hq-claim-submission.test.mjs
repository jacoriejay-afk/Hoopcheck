import test from "node:test";
import assert from "node:assert/strict";
import {confirmClaimReceipt,submitVerifiedClaim} from "../../../lib/team-hq/claim-submission.ts";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const target={owner:id(1),entityType:"team",entityId:id(2),directory:"women",scoped:true};
const proof={path:id(1)+"/proof.pdf",email:"manager@club.example"};
const row={id:id(3),requester_id:target.owner,entity_type:"team",entity_id:target.entityId,team_directory:"women",status:"pending",proof_document_path:proof.path,organization_email:proof.email};
function fixture({existing=null,lost=false,wrong=false,changedAt=0}={}){
 let checks=0,stored=null;const calls=[];
 return {calls,input:{target,proof,current:async()=>{if(++checks===changedAt)throw Error("Session changed");},
 findActive:async()=>existing,upload:async()=>{calls.push("upload");},
 insert:async()=>{calls.push("insert");stored=wrong?{...row,team_directory:"men"}:row;if(lost)throw Error("Lost acknowledgement");},
 readExact:async()=>{calls.push("read");return stored;}}};
}
test("Team HQ confirms exact persisted claim after lost acknowledgement without repeat upload or insert",async()=>{
 const f=fixture({lost:true});assert.deepEqual(await submitVerifiedClaim(f.input),{status:"pending",existing:false});assert.deepEqual(f.calls,["upload","insert","read"]);
});
test("existing owned claim is returned without upload or write",async()=>{
 const f=fixture({existing:{...row,status:"approved"}});assert.deepEqual(await submitVerifiedClaim(f.input),{status:"approved",existing:true});assert.deepEqual(f.calls,[]);
});
test("foreign directory, owner or evidence never confirms a claim",async()=>{
 for(const value of [{...row,team_directory:"men"},{...row,requester_id:id(4)},{...row,proof_document_path:id(1)+"/other.pdf"},{...row,organization_email:"other@club.example"}])assert.throws(()=>confirmClaimReceipt(value,target,proof));
 const f=fixture({wrong:true});await assert.rejects(submitVerifiedClaim(f.input));assert.deepEqual(f.calls,["upload","insert","read"]);
});
test("changed account prevents claim write after evidence upload",async()=>{
 const f=fixture({changedAt:3});await assert.rejects(submitVerifiedClaim(f.input));assert.deepEqual(f.calls,["upload"]);
});
