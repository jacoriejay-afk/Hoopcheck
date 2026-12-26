import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createDmMachineBackendVersionReader as create} from "../lib/server/dm-machine-backend-version-reader.mjs";
const t=1700000000000,O="https://oibsppyngtbfaitlxlvl.supabase.co";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const actor=id(1),peer=id(2),att=id(3),scan=id(4),obj=id(5),cap=id(6),thread=id(7),permit=id(8),fence=id(9);
const source=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4z8AAAAMBAQD3A0FDAAAAAElFTkSuQmCC","base64");
const digest=createHash("sha256").update(source).digest("hex");
const input={capability_id:cap,attachment_id:att,scan_id:scan};
const p={...input,bucket:"hoop-dm-media",owner_id:actor,peer_id:peer,conversation_id:thread,object_id:obj,version:"v-a",path:thread+"/"+actor+"/"+att+"/tiny.png",slot:"source",kind:"photo",expectedSize:source.length,expected_sha256:digest,maxBytes:4096,expires:t+60000,state:"claimed",archived_at:null,is_delete_marker:false,is_versioned:false,public:false,size:source.length,mime:"image/png",etag:'"fixture"',permit_id:permit,fence,epoch:"42",permit_state:"reserved",permit_expires_at:t+30000,sha256:null};
const info={id:obj,name:p.path,version:p.version,bucket_id:p.bucket,archived_at:null,is_delete_marker:false,is_versioned:false,size:p.size,content_type:p.mime,etag:p.etag,content_encoding:null};
const conf={...p,permit_state:"confirmed",sha256:digest};
function fixture({proof=p,confirmed=conf,metadata=info,body=source,headers={},status=200,redirect=false,enabled=true,origin=O,clock=()=>t,complete,begin}={}){
 const calls=[],requests=[];
 const read=create({enabled,projectOrigin:origin,now:clock,
  beginExact:async s=>{calls.push("begin");assert.deepEqual(s,input);return begin?await begin():proof},
  completeExact:async s=>{calls.push("complete");assert.deepEqual(s,{permit_id:permit,fence,epoch:p.epoch,sha256:digest,size:source.length});return complete?await complete():confirmed},
  retireExact:async s=>{calls.push("retire");assert.deepEqual(s,input);return true},
  fetchStorage:async(u,opts)=>{
   calls.push(u.includes("/info/")?"info":"get");requests.push({url:u,method:opts.method,redirect:opts.redirect,cache:opts.cache,headers:opts.headers});
   if(redirect)return {status:200,redirected:true};
   const r=u.includes("/info/")?new Response(JSON.stringify(metadata),{headers:{"Content-Type":"application/json"}}):
    new Response(body,{status,headers:{"Content-Type":p.mime,"Content-Length":String(p.size),ETag:p.etag,...headers}});
   Object.defineProperty(r,"url",{value:u});return r;
  }});
 return {read,calls,requests};
}
test("default dark, exact isolated project only",()=>{assert.equal(create(),null);assert.equal(fixture({enabled:false}).read,null);assert.equal(fixture({origin:"https://prod.invalid"}).read,null)});
test("caller cannot supply URL, path, version, token or additional identity; no effects",async()=>{
 for(const patch of [{url:"https://other.invalid"},{path:p.path},{version:p.version},{token:"bad"},{owner_id:actor},{attachment_id:"bad"}]){
  const f=fixture();assert.equal(await f.read({...input,...patch}),null);assert.deepEqual(f.calls,[]);
 }
});
test("fixed version INFO/GET then independently confirmed same epoch digest; raw bytes returned only after commit",async()=>{
 const f=fixture(),r=await f.read(input);assert.deepEqual(r.proof,conf);assert.deepEqual(r.bytes,source);
 assert.deepEqual(f.calls,["begin","info","get","complete"]);
 for(const req of f.requests){let u=new URL(req.url);assert.equal(u.origin,O);assert.equal(u.searchParams.get("versionId"),p.version);assert.equal(req.method,"GET");assert.equal(req.redirect,"error");assert.equal(req.cache,"no-store");assert.deepEqual(req.headers,{"Accept-Encoding":"identity"})}
 assert.equal(await f.read(input),null);assert.deepEqual(f.calls,["begin","info","get","complete"]);
 r.bytes.fill(0); // caller owns and must clear its own verified bytes
});
test("oversize, wrong path/identity/gate or epoch proofs fail before provider effect",async()=>{
 for(const patch of [{size:4097},{size:68},{expected_sha256:"a".repeat(64)},{maxBytes:100000},{epoch:"-1"},{peer_id:actor},{path:"foreign"},{bucket:"foreign"},{archived_at:"x"},{is_versioned:true},{is_delete_marker:true},{state:"held"},{permit_expires_at:t},{sha256:digest},{permit_state:"confirmed"}]){
  const f=fixture({proof:{...p,...patch}});assert.equal(await f.read(input),null);assert.deepEqual(f.calls,["begin","retire"]);
 }
});
test("wrong INFO version/metadata never reads bytes; no redirect or partial provider response admitted",async()=>{
 for(const patch of [{version:"v-b"},{id:id(10)},{name:"wrong"},{is_versioned:true},{etag:"wrong"},{content_encoding:"gzip"}]){
  const f=fixture({metadata:{...info,...patch}});assert.equal(await f.read(input),null);assert.deepEqual(f.calls,["begin","info","retire"]);
 }
 for(const options of [{headers:{ETag:"wrong"}},{headers:{"Content-Encoding":"gzip"}},{status:206},{body:Buffer.concat([source,Buffer.from("x")])},{body:source.subarray(1)},{redirect:true}]){
  const f=fixture(options);assert.equal(await f.read(input),null);assert.ok(!f.calls.includes("complete"));assert.ok(f.calls.includes("retire"));
 }
});
test("same size unexpected synthetic bytes never complete or forward",async()=>{
 const bad=Buffer.from(source);bad[bad.length-1]^=1;
 const f=fixture({body:bad});assert.equal(await f.read(input),null);assert.deepEqual(f.calls,["begin","info","get","retire"]);
});
test("independent confirmation drift, digest or missing epoch burns; no bytes reach worker",async()=>{
 for(const confirmed of [null,p,{...conf,epoch:"43"},{...conf,sha256:"a".repeat(64)},{...conf,version:"replacement"},{...conf,owner_id:peer},{...conf,fence:id(10)}]){
  const f=fixture({confirmed});assert.equal(await f.read(input),null);assert.deepEqual(f.calls,["begin","info","get","complete","retire"]);
  assert.equal(await f.read(input),null);assert.equal(f.calls.filter(x=>x==="get").length,1);
 }
});
test("pending confirmation cannot return bytes, overlapping/replayed requests denied",async()=>{
 let release;
 const f=fixture({complete:()=>new Promise(resolve=>{release=resolve})});
 const pending=f.read(input);
 while(!release)await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(f.calls,["begin","info","get","complete"]);assert.equal(await f.read(input),null);
 release(conf);const r=await pending;assert.equal(r.proof.sha256,digest);r.bytes.fill(0);
 assert.equal(await f.read(input),null);
});
