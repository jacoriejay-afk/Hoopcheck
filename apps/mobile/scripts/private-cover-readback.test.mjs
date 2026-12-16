import test from "node:test";
import assert from "node:assert/strict";
import {ownCoverPhoto} from "../../../lib/auth/profile-cover-photo.ts";

const owner="11111111-1111-4111-8111-111111111111";
const auth={getSession:async()=>({data:{session:{access_token:"fixture",user:{id:owner}}}}),getUser:async()=>({data:{user:{id:owner}}})};
const bytes=(tail)=>new Uint8Array([255,216,255,tail]);
const jpeg=(tail)=>new Response(bytes(tail),{headers:{"content-type":"image/jpeg","content-length":"4"}});
test("private cover reads use unique cache keys and require exact replacement bytes",async()=>{
 const reads=new Set(), seen=[];
 let stored=5;
 const request=async(url,init)=>{
  const target=new URL(url);seen.push(init.method);
  assert.equal(target.origin,"https://fixture.test");assert.equal(init.headers.Authorization,"Bearer fixture");
  if(init.method==="POST"){assert.equal(init.body.get("cacheControl"),"0");return new Response();}
  assert.equal(init.method,"GET");assert.equal(init.cache,"no-store");
  const v=target.searchParams.get("v");assert.ok(v);assert.equal(reads.has(v),false);reads.add(v);
  return jpeg(stored);
 };
 const photo=new Blob([bytes(7)],{type:"image/jpeg"});
 const run=(operation)=>ownCoverPhoto({auth},owner,"https://fixture.test/","public-fixture",operation,operation==="save"?photo:undefined,request);
 await assert.rejects(run("save"),/could not be confirmed/);
 stored=7;
 assert.equal(await run("save"),"data:image/jpeg;base64,"+Buffer.from(bytes(7)).toString("base64"));
 await run("read");assert.deepEqual(seen,["POST","GET","POST","GET","GET"]);
});

test("cover removal accepts only the Storage missing-object error, not generic HTTP 400",async()=>{
 const absent={statusCode:"404",error:"not_found",message:"Object not found",code:"NoSuchKey"};
 for(const result of [absent,{...absent,code:"AccessDenied"},{...absent,statusCode:"403"}]){
  const calls=[];
  const request=async(_url,init)=>{
   calls.push(init.method);
   if(init.method==="DELETE")return new Response();
   return Response.json(result,{status:400});
  };
  const removal=ownCoverPhoto({auth},owner,"https://fixture.test/","public-fixture","remove",undefined,request);
  if(result===absent)assert.equal(await removal,null);
  else await assert.rejects(removal,/could not be loaded/);
  assert.deepEqual(calls,["DELETE","GET"]);
 }
});
