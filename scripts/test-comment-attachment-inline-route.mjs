import assert from "node:assert/strict";
import {createRequire} from "node:module";
import {readFileSync} from "node:fs";
import path from "node:path";
import test from "node:test";

const repo=path.resolve(import.meta.dirname,"..");
const require=createRequire(import.meta.url);
const ts=require("typescript"),sharp=require("sharp");
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");

test("attachment routes use transactional receipt, exact caller visibility, and fail closed without Storage",async()=>{
 let current,ready=false,present=true,lost=false,postCalls=0,moderations=0,deny=false;
 const modules=new Map();
 const rpc=(role,name,args)=>{
  assert.ok(name.includes("_inline_")||["hoopfeed_comment_attachment_target","hoopfeed_comment_attachment_admit","hoopfeed_comment_attachment_close_unclaimed"].includes(name),name);
  const worker=["inline_ready","inline_claim","inline_record_text","close_unclaimed"].some(s=>name.endsWith(s));
  assert.equal(role,worker?"worker":"viewer");
  let data=null,error=null;
  if(name.endsWith("inline_ready"))data=ready;
  if(name.endsWith("target"))data=!deny&&args.p_post===id(2);
  if(name.endsWith("admit")){
   if(!current){current={scope:args.p_sha,state:"pending"};data={outcome:"admitted",admission_id:id(5)};}
   else data=args.p_sha!==current.scope?{outcome:"conflict"}:{outcome:"existing",admission_id:id(5)};
  }
  if(name.endsWith("inline_receipt"))data=current.state;
  if(name.endsWith("inline_lookup")&&present&&current&&args.p_request===id(3)&&args.p_post===id(2)&&args.p_parent===null){
   data=current.bytes?{status:"committed",comment_id:id(9)}:{status:"pending",comment_id:null};
  }
  if(name.endsWith("inline_claim"))data={outcome:current.proof?"existing":"claimed",object_id:id(8),review_id:current.proof??(current.proof=args.p_proof)};
  if(name.endsWith("inline_record_text"))data=args.p_proof===current.proof;
  if(name.endsWith("inline_publish")){
   assert.equal(args.p_post,id(2));
   assert.equal(args.p_parent,null);
   assert.equal(args.p_submission_sha,current.scope);
   assert.equal(args.p_text,"Great pass.");
   if(args.p_bytes&&!current.bytes){
    postCalls++;current.bytes=args.p_bytes;current.state="committed";
    if(lost){lost=false;error=new Error("response interrupted");}
   }
   if(current.bytes)data=id(9);
  }
  if(name.endsWith("inline_presence"))data=present&&args.p_post===id(2)&&current?.bytes?[{comment_id:id(9)}]:[];
  if(name.endsWith("inline_read"))data=args.p_post===id(2)&&args.p_comment===id(9)&&current?.bytes?{media_base64:current.bytes,media_type:"image/jpeg"}:null;
  if(name.endsWith("close_unclaimed"))current.state="closed";
  const result=Object.assign(Promise.resolve({data,error}),{maybeSingle:()=>Promise.resolve({data,error})});
  return {abortSignal:()=>result};
 };
 function local(file){
  const f=path.extname(file)?file:file+".ts";
  if(modules.has(f))return modules.get(f).exports;
  const mod={exports:{}};modules.set(f,mod);
  const js=ts.transpileModule(readFileSync(f,"utf8"),{compilerOptions:{esModuleInterop:true,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  const dep=name=>name==="@supabase/supabase-js"?{createClient:(_origin,key)=>{
   const role=key==="fixture-worker"?"worker":"viewer";
   return {get storage(){throw new Error("Storage must never be called");},auth:{getUser:async()=>({data:{user:{id:id(1),email_confirmed_at:"confirmed"}}})},rpc:(name,args)=>rpc(role,name,args)};
  }}:name.endsWith("/auth/mfa-core")?{assuranceForVerifiedUser:()=>({required:false,expiresAt:Date.now()+60000})}:name.startsWith(".")?local(path.resolve(path.dirname(f),name)):require(name);
  new Function("require","module","exports",js)(dep,mod,mod.exports);
  return mod.exports;
 }
 const {uploadCommentAttachment:upload,readCommentAttachment:read,commentAttachmentPresence:presence,commentAttachmentReceipt:receipt}=local(path.join(repo,"lib/server/comment-media-storage.ts"));
 const originalFetch=globalThis.fetch;
 const settings={HOOPFEED_COMMENT_ATTACHMENTS_SERVER_ENABLED:"true",NEXT_PUBLIC_SUPABASE_URL:"https://fixture.invalid",NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"fixture-viewer",SUPABASE_SERVICE_ROLE_KEY:"fixture-worker",OPENAI_API_KEY:"fixture-moderation"};
 const saved=Object.fromEntries(Object.keys(settings).map(k=>[k,process.env[k]]));Object.assign(process.env,settings);
 const img=await sharp({create:{width:80,height:80,channels:3,background:"#113355"}}).png().toBuffer();
 function post(text="Great pass."){
  const form=new FormData();
  for(const [k,v] of Object.entries({postId:id(2),requestId:id(3),kind:"photo",text}))form.set(k,v);
  form.set("file",new File([img],"fixture.png",{type:"image/png"}));
  return new Request("http://localhost",{method:"POST",headers:{authorization:"Bearer fixture"},body:form});
 }
 function req(body){return new Request("http://localhost",{method:"POST",headers:{authorization:"Bearer fixture","content-type":"application/json"},body:JSON.stringify(body)});}
 try{
  globalThis.fetch=async url=>{assert.equal(String(url),"https://api.openai.com/v1/moderations");moderations++;return Response.json({results:[{flagged:false}]});};
  assert.equal((await upload(post())).status,503);
  assert.equal(moderations,0);
  ready=true;deny=true;
  assert.equal((await upload(post())).status,404);
  deny=false;lost=true;
  assert.equal((await upload(post())).status,409);
  assert.equal(postCalls,1);
  assert.equal(moderations,2);
  const lookup={postId:id(2),parentId:null,requestId:id(3)};
  assert.deepEqual(await (await receipt(req(lookup))).json(),{status:"committed",commentId:id(9)});
  assert.equal((await receipt(req({...lookup,requestId:id(4)}))).status,404);
  assert.equal((await receipt(req({postId:id(2),requestId:id(3)}))).status,400);
  assert.equal((await receipt(req({...lookup,extra:"bytes"}))).status,400);
  assert.equal(moderations,2);
  assert.equal(postCalls,1);
  const replay=await upload(post());
  assert.equal(replay.status,200);
  assert.deepEqual(await replay.json(),{status:"committed",commentId:id(9)});
  assert.equal(postCalls,1);
  assert.equal(moderations,2);
  assert.equal((await upload(post("Different."))).status,409);
  const allowed=await read(req({postId:id(2),commentId:id(9)}));
  assert.equal(allowed.headers.get("cache-control"),"private, no-store");
  assert.equal((await sharp(Buffer.from(await allowed.arrayBuffer())).metadata()).format,"jpeg");
  assert.equal((await read(req({postId:id(12),commentId:id(9)}))).status,404);
  present=false;
  assert.equal((await receipt(req(lookup))).status,404);
  assert.deepEqual(await (await presence(req({postId:id(2),commentIds:[id(9)]}))).json(),{commentIds:[]});
  assert.equal((await read(req({postId:id(2),commentId:id(9)}))).status,404);
 }finally{
  globalThis.fetch=originalFetch;
  for(const [k,v] of Object.entries(saved))if(v===undefined)delete process.env[k];else process.env[k]=v;
 }
});
