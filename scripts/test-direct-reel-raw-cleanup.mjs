import test from "node:test";
import assert from "node:assert/strict";
import {cleanupDirectReelRaw} from "../lib/hoopreels/direct-draft-raw-cleanup.mjs";
const owner="a0000000-0000-0000-0000-000000000000",draft="b0000000-0000-0000-0000-000000000000";
const path=owner+"/"+draft+".mp4",fence="c0000000-0000-0000-0000-000000000000",id="d0000000-0000-0000-0000-000000000000";
const date="2026-12-20T00:00:00Z",version="exact-version";
const bound={owner,draft,path,fence,storage_id:id,version,updated_at:date};
const seen={state:"present",id,version,updated_at:date};
const absent={state:"absent_confirmed"};
function fake(plan=bound,states=[seen,absent],exactVersions=true){
 const calls=[];
 const db={plan:async(...args)=>{calls.push(["plan",...args]);return plan;},confirm:async(...args)=>{calls.push(["confirm",...args]);return true;}};
 const storage={exactVersions,inspectExactPath:async obj=>{calls.push(["inspect",obj]);return states.shift();},removeExactVersion:async obj=>{calls.push(["remove",obj]);}};
 return {calls,run:()=>cleanupDirectReelRaw({owner,draft,db,storage})};
}
test("cleanup requires complete absence, exact private key and exact version before receipt",async()=>{
 const f=fake();assert.equal(await f.run(),"cleaned");
 assert.deepEqual(f.calls.find(c=>c[0]==="remove")?.[1],{bucket:"hoopreels-private-drafts",path,id,versionId:version,updatedAt:date});
 assert.deepEqual(f.calls.at(-1),["confirm",owner,draft,fence]);
});
test("rejects different owner/path/bytes version and adapters without exact support",async()=>{
 for(const f of [fake({...bound,owner:draft}),fake({...bound,path:"feed/private.mp4"}),fake(bound,[{...seen,version:"replaced"}]),fake(bound,[seen,absent],false)]){
  assert.equal(await f.run(),"held");assert.equal(f.calls.some(c=>c[0]==="remove"||c[0]==="confirm"),false);
 }
});
test("unknown absence does not become a receipt or trigger a path delete",async()=>{
 const f=fake(bound,[seen,{state:"unknown"}]);assert.equal(await f.run(),"held");assert.equal(f.calls.some(c=>c[0]==="confirm"),false);
 const before=fake(bound,[{state:"unknown"}]);assert.equal(await before.run(),"held");assert.equal(before.calls.some(c=>c[0]==="remove"),false);
});
test("a replay after an exactly verified removal records the same fenced receipt without another removal",async()=>{
 const f=fake(bound,[absent]);assert.equal(await f.run(),"cleaned");assert.equal(f.calls.some(c=>c[0]==="remove"),false);
});
test("an unconfirmed upload is never removed by key without an exact version bound",async()=>{
 const f=fake({...bound,storage_id:null,version:null,updated_at:null},[seen]);assert.equal(await f.run(),"held");assert.equal(f.calls.some(c=>c[0]==="remove"),false);
});
