import test from "node:test";
import assert from "node:assert/strict";
import {createExactPrivateReelStorage} from "../lib/hoopreels/direct-reel-versioned-storage.mjs";
import {cleanupDirectReelRaw} from "../lib/hoopreels/direct-draft-raw-cleanup.mjs";
import {isolatedProjectOrigin} from "../lib/server/isolated-worker-project.mjs";
const owner="a5b654a0-58a8-4b73-a002-800ff012ba44",draft="d0a7306f-34aa-498d-b1a2-08178f310e91",objectId="2f7beccd-4498-4ab8-830a-37ad1e4a2ad5";
const fence="3f7beccd-4498-4ab8-830a-37ad1e4a2ad5";
const path=owner+"/"+draft+".mp4",bucket="hoopreels-private-drafts",version="one-fixture",updatedAt="2026-12-20T15:00:00.01234+00:00",size=3;
const expected={path,bucket,objectId,version,updatedAt,size,mime:"video/mp4"};
function mock(){
 const calls=[],state={version,updatedAt,removed:false,more:false,size,chunks:[Uint8Array.of(1,2,3)]};
 const storage={
  async getBucket(n){assert.equal(n,bucket);return {data:{id:bucket,public:false,versioning_status:"DISABLED"}};},
  from(n){assert.equal(n,bucket);return {
   async info(p,v){calls.push("info");assert.equal(p,path);assert.deepEqual(v,{versionId:version});
    return {data:{id:objectId,bucketId:bucket,name:draft+".mp4",version:state.version,lastModified:state.updatedAt,
     isDeleteMarker:false,size:state.size,contentType:"video/mp4"}};},
   download(p,v){calls.push("download");assert.equal(p,path);assert.deepEqual(v,{versionId:version});return {
    async asStream(){return {data:new ReadableStream({start(c){for(const b of state.chunks)c.enqueue(b);c.close();}})};}
   };},
   async listV2(input){calls.push("list");assert.equal(input.prefix,path);assert.equal(input.exactMatch,true);
    assert.equal(input.noncurrentVersions,"include");assert.equal(input.deleteMarkers,"include");
    return {data:{hasNext:state.more,folders:[],objects:state.removed?[]:[{key:path,id:objectId,version:state.version,updated_at:state.updatedAt,archived_at:null,is_delete_marker:false}]}};},
   async remove(entries){calls.push("remove");assert.deepEqual(entries,[{path,versionId:version}]);
    state.removed=true;return {data:[{id:objectId,version}]};},
  };},
 };
 return {storage,calls,state,open:()=>createExactPrivateReelStorage({origin:isolatedProjectOrigin,approved:true,storage})};
}
test("pinned read verifies the version and real microsecond timestamp before and after bounded bytes",async()=>{
 const d=mock(),s=await d.open();d.state.updatedAt="2026-12-20T15:00:00.012340Z";
 assert.deepEqual(await s.readExact(expected),{bytes:Buffer.from([1,2,3]),binding:expected});
 assert.deepEqual(d.calls,["info","download","info"]);
 d.state.updatedAt="2026-12-20T15:00:00.012349Z";
 await assert.rejects(s.readExact(expected));assert.equal(d.calls.filter(v=>v==="download").length,1);
 d.state.updatedAt=updatedAt;d.state.chunks=[Uint8Array.of(1,2,3,4)];
 await assert.rejects(s.readExact(expected));
});
test("cleanup removes exactly a pinned key-version and confirms all versions and markers are absent",async()=>{
 const d=mock(),s=await d.open(),calls=[];
 const db={plan:async()=>({owner,draft,path,fence,storage_id:objectId,version,updated_at:updatedAt}),
  confirm:async(a,b,c)=>{calls.push([a,b,c]);return true;}};
 d.state.more=true;
 assert.equal(await cleanupDirectReelRaw({owner,draft,db,storage:s}),"held");
 assert.ok(!d.calls.includes("remove"));assert.equal(calls.length,0);
 d.state.more=false;
 assert.deepEqual(await s.inspectExactPath({bucket,path}),{state:"present",id:objectId,version,updated_at:updatedAt});
 assert.equal(await cleanupDirectReelRaw({owner,draft,db,storage:s}),"cleaned");
 assert.deepEqual(calls,[[owner,draft,fence]]);
 assert.equal(d.calls.filter(v=>v==="remove").length,1);
});
test("no fallback for foreign paths or unsupported older client",async()=>{
 const d=mock(),s=await d.open();
 await assert.rejects(s.readExact({...expected,bucket:"hoopfeed-private-videos"}));
 await assert.rejects(s.removeExactVersion({...expected,path:"arbitrary.mp4",id:objectId,versionId:version}));
 assert.deepEqual(d.calls,[]);
 await assert.rejects(createExactPrivateReelStorage({origin:"https://hoopcheck.online",approved:true,storage:d.storage}));
 d.storage.from=()=>({info(){}});
 await assert.rejects(d.open());
});
test("pinned HTTP requests use the isolated origin and the documented versioned read/delete shapes",async()=>{
 const {createIsolatedReelStorageTransport}=await import("../lib/hoopreels/direct-reel-storage-transport.mjs");
 const {isolatedProjectRef}=await import("../lib/server/isolated-worker-project.mjs");
 const key="e30."+Buffer.from(JSON.stringify({role:"service_role",ref:isolatedProjectRef})).toString("base64url")+".fixture";
 const calls=[];
 const j=data=>new Response(JSON.stringify(data),{headers:{"content-type":"application/json"}});
 const t=createIsolatedReelStorageTransport({origin:isolatedProjectOrigin,approvedRef:isolatedProjectRef,key,
  fetcher:async(u,o)=>{
   assert.equal(u.origin,isolatedProjectOrigin);
   assert.equal(o.redirect,"error");assert.equal(o.cache,"no-store");
   const p=u.pathname;calls.push([o.method,p,u.searchParams.get("versionId")]);
   if(p.includes("/bucket/"))return j({id:bucket,public:false,versioning_status:"DISABLED"});
   if(p.includes("/object/info/"))return j({bucket_id:bucket,id:objectId,name:draft+".mp4",
    version,last_modified:updatedAt,size,content_type:"video/mp4",is_delete_marker:false});
   if(p.includes("/object/list-v2/"))return j({hasNext:false,folders:[],objects:[{key:path,id:objectId,
     version,updated_at:updatedAt,is_delete_marker:false,archived_at:null}]});
   if(o.method==="DELETE"){
    assert.deepEqual(JSON.parse(o.body),{prefixes:[{path,versionId:version}]});
    return j([{id:objectId,version}]);
   }
   return new Response(Uint8Array.of(1,2,3),{headers:{"content-type":"video/mp4"}});
  }});
 const adapter=await createExactPrivateReelStorage({origin:isolatedProjectOrigin,storage:t,approved:true});
 assert.deepEqual((await adapter.readExact(expected)).bytes,Buffer.from([1,2,3]));
 await adapter.removeExactVersion({...expected,id:objectId,versionId:version});
 assert.deepEqual(calls,[
  ["GET","/storage/v1/bucket/"+bucket,null],
  ["GET","/storage/v1/object/info/"+bucket+"/"+path,version],
  ["GET","/storage/v1/object/"+bucket+"/"+path,version],
  ["GET","/storage/v1/object/info/"+bucket+"/"+path,version],
  ["POST","/storage/v1/object/list-v2/"+bucket,null],
  ["DELETE","/storage/v1/object/"+bucket,null],
 ]);
 assert.throws(()=>t.from(bucket).remove([path]));
 assert.throws(()=>t.from(bucket).download(path,{}));
});
