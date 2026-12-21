import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createProtectedRawClosure as create} from './protected-raw-closure.mjs';
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const owner=id(1),draft=id(2),path=owner+"/"+draft+".mp4",bucket="hoopreels-private-drafts";
const plan={owner,draft,fence:id(3),storage_id:id(4),version:id(5),path,updated_at:"2026-12-21T05:59:25.682582+00:00"};
const bind={reel:id(8),runId:"1456"};
function fixture(o={}){
 const calls=[];let present=o.absent!==true,authorized=false;
 const verify=(b,p)=>{assert.equal(b,bind);assert.deepEqual(p,{fence:plan.fence,id:plan.storage_id,version:plan.version,updatedAt:plan.updated_at});};
 const close=create({stillCurrent:async()=>!o.paused,
  db:{plan:async()=>o.young?null:plan,
   authorize:async(b,p)=>{verify(b,p);calls.push("authorize");if(authorized||o.deny)return false;authorized=true;return true;},
   confirm:async(b,p)=>{verify(b,p);calls.push("confirm");return !present&&authorized;}},
  storage:{getBucket:async b=>{assert.equal(b,bucket);return {data:{id:bucket,public:false,versioning_status:"ENABLED"}};},
   from(b){assert.equal(b,bucket);return {
    listV2:async q=>{assert.equal(q.prefix,path);assert.equal(q.exactMatch,true);assert.equal(q.noncurrentVersions,"include");assert.equal(q.deleteMarkers,"include");
      return {data:{objects:present?[{key:path,id:plan.storage_id,version:o.badVersion?id(6):plan.version,archived_at:null,is_delete_marker:false,
       updated_at:o.badTime?"2026-12-21T05:59:25.683Z":"2026-12-21T05:59:25.682Z"}]:[],folders:[],hasNext:!!o.incomplete}};
    },
    remove:async q=>{assert.deepEqual(q,[{path,versionId:plan.version}]);calls.push("remove");if(!o.unchanged)present=false;
      if(o.lost)throw Error("lost response");return {data:[{id:plan.storage_id,version:plan.version}]};}
   };}
  }});
 return {close:()=>close(bind),calls};
}
test('exact native phase and complete private inventory authorize only exact version removal',async()=>{
 const f=fixture();assert.equal(await f.close(),true);assert.deepEqual(f.calls,["authorize","remove","confirm"]);
});
test('wait, mismatches or incomplete version inventory never issue deletion',async()=>{
 for(const o of [{young:true},{badVersion:true},{badTime:true},{incomplete:true},{paused:true}]){
  const f=fixture(o);assert.equal(await f.close(),false);assert.deepEqual(f.calls,[]);
 }
});
test('lost deletion acknowledgment is reconciled by absence without repeating deletion',async()=>{
 const f=fixture({lost:true});assert.equal(await f.close(),false);assert.equal(await f.close(),true);
 assert.deepEqual(f.calls,["authorize","remove","confirm"]);
});
test('missing durable native proof or still-present version cannot confirm or auto-delete twice',async()=>{
 const a=fixture({absent:true});assert.equal(await a.close(),false);assert.deepEqual(a.calls,["confirm"]);
 const b=fixture({unchanged:true});assert.equal(await b.close(),false);assert.equal(await b.close(),false);
 assert.deepEqual(b.calls,["authorize","remove","authorize"]);
});
