import {test} from "node:test";
import assert from "node:assert/strict";
import {validateExportResponse} from "../src/native/accountExport.ts";
const id="11111111-1111-4111-8111-111111111111",expires_at="2027-01-01T00:00:00Z",now=Date.parse("2026-12-10T00:00:00Z");
const base={id,complete:false,row_count:1,expires_at};
test("existing v1 and versioned v2 attendance exports retain their scope and pagination",()=>{
 for(const scope of ["owned-records-v1","owned-records-v2-attendance","owned-records-v3-group-chat"]){
  const j=validateExportResponse({...base,scope,state:"ready"},"status",id,0,now);
  assert.equal(j.kind,"job");assert.equal(j.value.scope,scope);
  const p=validateExportResponse({...base,scope,rows:[{ordinal:1,section:"arena_self_attendance",data:{game_id:id,mode:"self_reported"}}],next_after:null},"download",id,0,now);
  assert.equal(p.kind,"page");assert.equal(p.value.scope,scope);assert.equal(p.value.rows[0].data.mode,"self_reported");
 }
});
test("unrecognized scope, completion claims and malformed cursor remain rejected",()=>{
 for(const scope of ["owned-records-v2","owned-records-v3",null])assert.throws(()=>validateExportResponse({...base,scope,state:"ready"},"status",id,0,now));
 assert.throws(()=>validateExportResponse({...base,scope:"owned-records-v2-attendance",state:"ready",complete:true},"status",id,0,now));
 assert.throws(()=>validateExportResponse({...base,scope:"owned-records-v2-attendance",rows:[{ordinal:1,section:"arena_self_attendance",data:{}}],next_after:1},"download",id,0,now));
});
