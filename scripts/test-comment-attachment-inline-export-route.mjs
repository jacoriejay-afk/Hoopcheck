import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";

const repo=path.resolve(import.meta.dirname,".."),require=createRequire(import.meta.url);
const ts=require("typescript");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");

test("inline export HTTP: exact v9 owner/job, canonical bytes, no scoped fallback",async()=>{
 const raw=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR42mNk+M/wHwAF/gL+9q7lgAAAAABJRU5ErkJggg==","base64");
 const expires_at=new Date(Date.now()+100000).toISOString(),project="exportfixture0000001";
 const scope="x-hoopcheck-export-scope",version="owned-records-v9-comment-media";
 const env={ACCOUNT_EXPORT_FULFILLMENT_ENABLED:"true",ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED:"false",
  ACCOUNT_EXPORT_EXPECTED_PROJECT_REF:project,NEXT_PUBLIC_SUPABASE_URL:"https://"+project+".supabase.co",
  NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"fixture public"};
 const former=Object.fromEntries(Object.keys(env).map(k=>[k,process.env[k]]));Object.assign(process.env,env);
 let downloadCount=0,authCount=0,corrupt=false,changed=false,revoke=false,originMismatch=false;
 function fixture(url,key,config){
  assert.equal(key,"fixture public");assert.equal(url,env.NEXT_PUBLIC_SUPABASE_URL);
  assert.equal(config.global.headers.Authorization,"Bearer fixture-token");
  return {auth:{
   getUser:async()=>{authCount++;return {data:{user:{id:id(1),email_confirmed_at:"yes"}}};},
   getClaims:async()=>({data:{claims:{sub:id(1),role:"authenticated"}}}),
  },rpc:(name,args)=>({abortSignal:async()=>{
   if(originMismatch)await config.global.fetch("https://wrong-project.invalid/rest/v1/");
   if(name==="confirm_active_account_session")return {data:!(revoke&&downloadCount>0)};
   if(args.p_job!==id(2))return {error:{code:"42501"}};
   if(name==="account_export_inline_comment_manifest")return {data:{
    version:"inline-comment-media-v1",job_id:id(2),complete:false,items:[{id:id(3),media_type:"image/png",bytes:raw.length,private_ignored:"never expose"}],next_after:null,
   }};
   assert.equal(name,"account_export_inline_comment_download");
   if(args.p_item!==id(3))return {error:{code:"42501"}};
   downloadCount++;
   return {data:{owner_id:id(1),job_id:id(2),item_id:id(3),attachment_id:id(changed&&downloadCount%2===0?47:4),post_id:id(5),comment_id:id(6),media_type:"image/png",
    canonical_sha:createHash("sha256").update(raw).digest("hex"),media_base64:corrupt?Buffer.alloc(raw.length,1).toString("base64"):raw.toString("base64"),bytes:raw.length,expires_at}};
  }})};
 }
 const cache=new Map();
 function local(file){
  const f=path.extname(file)?file:file+".ts";
  if(cache.has(f))return cache.get(f).exports;
  const mod={exports:{}};cache.set(f,mod);
  const js=ts.transpileModule(readFileSync(f,"utf8"),{fileName:f.endsWith(".mjs")?f+".ts":f,compilerOptions:{esModuleInterop:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const dep=name=>name==="@supabase/supabase-js"?{createClient:fixture}:name.endsWith("/auth/mfa-core")?{assuranceForVerifiedUser:()=>({required:false,expiresAt:Date.now()+60000})}:name.startsWith(".")?local(path.resolve(path.dirname(f),name)):require(name);
  new Function("require","module","exports",js)(dep,mod,mod.exports);return mod.exports;
 }
 const {POST}=local(path.join(repo,"app/api/account/export-comment-media/route.ts"));
 const request=(body,scopeValue=version)=>new Request("https://hoopcheck.online/api/account/export-comment-media",{
  method:"POST",headers:{"content-type":"application/json",authorization:"Bearer fixture-token",[scope]:scopeValue},body:JSON.stringify(body),
 });
 const manifest={action:"manifest",job:id(2)},download={action:"download",job:id(2),item:id(3)};
 try{
  assert.equal((await POST(request(manifest))).status,503);
  assert.equal(authCount,0);
  process.env.ACCOUNT_EXPORT_COMMENT_MEDIA_V9_ENABLED="true";
  assert.equal((await POST(request(manifest,"legacy"))).status,403);
  assert.equal(authCount,0);
  const page=await POST(request(manifest));
  assert.equal(page.status,200);
  assert.match(page.headers.get("cache-control"),/no-store/);
  assert.deepEqual(await page.json(),{version:"inline-comment-media-v1",job_id:id(2),complete:false,items:[{id:id(3),media_type:"image/png",bytes:raw.length}],next_after:null});
  assert.equal((await POST(request({...download,job:id(5)}))).status,403);
  assert.equal((await POST(request({...download,item:id(5)}))).status,403);
  assert.equal((await POST(request({...download,path:"forged"}))).status,400);
  const success=await POST(request(download));
  assert.equal(success.status,200);assert.equal(success.headers.get("content-type"),"image/png");
  assert.equal(success.headers.get("content-length"),String(raw.length));
  assert.deepEqual(Buffer.from(await success.arrayBuffer()),raw);
  assert.equal(downloadCount,2,"both exact live receipts required");
  corrupt=true;assert.equal((await POST(request(download))).status,503);corrupt=false;
  downloadCount=0;changed=true;assert.equal((await POST(request(download))).status,503);changed=false;
  downloadCount=0;revoke=true;assert.equal((await POST(request(download))).status,403);revoke=false;
  originMismatch=true;assert.equal((await POST(request(manifest))).status,503);
 }finally{for(const [k,v] of Object.entries(former))if(v===undefined)delete process.env[k];else process.env[k]=v;}
});
