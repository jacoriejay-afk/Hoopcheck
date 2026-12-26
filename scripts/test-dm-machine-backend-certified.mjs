import test from "node:test";
import assert from "node:assert/strict";
import {createHash,generateKeyPairSync,sign} from "node:crypto";
import {verifyBackendCertifiedDmReceipt} from "../lib/server/dm-machine-backend-certified-receipt.mjs";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
const sha=x=>createHash("sha256").update(x).digest("hex");
const now=1700000000000;
const {privateKey,publicKey}=generateKeyPairSync("ed25519");
const cfg={backendCertified:true,policy:"a".repeat(64),model:"b".repeat(64),keyDigest:sha(publicKey.export({type:"spki",format:"der"})),key:publicKey};
const cap={permit:id(1),attachment:id(2),expires:now+30000};
const scan=id(3),raw=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR42mP4z8AAAAMBAQD3A0FDAAAAAElFTkSuQmCC","base64");
const object={slot:"source",id:id(5),version:"v1",mime:"image/png",size:raw.length,sha256:sha(raw),read_epoch:"3",read_receipt_id:id(9)};
const ctx={permit_id:cap.permit,attachment_id:cap.attachment,scan_id:scan,fence:id(4),kind:"photo",policy_sha256:cfg.policy,model_sha256:cfg.model,key_sha256:cfg.keyDigest,challenge:"c".repeat(64),expires:now+25000,objects:[object]};
function signed(change=()=>{}){
 const r={scope:"private-dm-local",policy_sha256:cfg.policy,model_sha256:cfg.model,attachment_id:cap.attachment,scan_id:scan,challenge:ctx.challenge,objects:[{slot:object.slot,id:object.id,version:object.version,mime:object.mime,size:object.size,sha256:sha(raw),decoded_all:true,visual:"clear",audio:"not_applicable"}]};
 change(r);return {receipt:r,signature:sign(null,Buffer.from(JSON.stringify(r)),privateKey).toString("base64")};
}
test("genuine signed classifier receipt matches independent backend bytes",()=>{
 assert.equal(verifyBackendCertifiedDmReceipt(cfg,ctx,cap,scan,signed(),now)?.decision,"clean");
});
test("a valid signature over different bytes cannot approve actual object",()=>{
 assert.equal(verifyBackendCertifiedDmReceipt(cfg,ctx,cap,scan,signed(r=>r.objects[0].sha256=sha("other bytes")),now),null);
});
test("disabled mode wrong scope missing certified proof and invalid expiry fail closed",()=>{
 for(const [c,p] of [[{...cfg,backendCertified:false},ctx],[cfg,{...ctx,kind:"video"}],[cfg,{...ctx,expires:now}],[cfg,{...ctx,objects:[{...object,read_epoch:null}]}],[cfg,{...ctx,objects:[{...object,read_receipt_id:undefined}]}],[cfg,{...ctx,objects:[{...object,sha256:undefined}]}],[cfg,{...ctx,objects:[{...object,size:4097}]}]])assert.equal(verifyBackendCertifiedDmReceipt(c,p,cap,scan,signed(),now),null);
});

import {handleBackendCertifiedDmBroker,backendCertifiedDmConfiguration} from "../lib/server/dm-machine-backend-certified-broker.mjs";
import {issueDmMachineCapabilityBundle} from "../lib/server/dm-machine-capability.mjs";
import {createIsolatedDmBackendHttpsMachineTransport,scanOverIsolatedDmBackendHttps} from "../lib/hoopchat/private-dm-backend-https-transport.mjs";
import {runPrivateDmMediaScan} from "../lib/hoopchat/private-dm-machine-worker.mjs";
const preview="https://fixture-backend-dm.vercel.app";
process.env.HOOPCHECK_DM_MACHINE_PREVIEW_ORIGIN=preview;
const key=Buffer.alloc(32,7),providerProof="e".repeat(64);
const env={HOOPCHECK_DM_MACHINE_BACKEND_ENABLED:"true",HOOPCHECK_DM_MACHINE_BACKEND_ATTACHMENT_ID:cap.attachment,
 HOOPCHECK_DM_MACHINE_BACKEND_CAPABILITY_KEY:key.toString("base64url"),HOOPCHECK_DM_MACHINE_BACKEND_PROVIDER_PROOF_SHA256:providerProof,HOOPCHECK_DM_MACHINE_BACKEND_FIXTURE_SHA256:sha(raw),
 VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"preview",VERCEL_URL:preview.slice(8),HOOPCHECK_DM_MACHINE_PREVIEW_ORIGIN:preview,
 NEXT_PUBLIC_SUPABASE_URL:"https://oibsppyngtbfaitlxlvl.supabase.co",HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF:"oibsppyngtbfaitlxlvl",
 SUPABASE_SERVICE_ROLE_KEY:"fixture."+Buffer.from(JSON.stringify({role:"service_role",ref:"oibsppyngtbfaitlxlvl"})).toString("base64url")+".fixture",
 HOOPCHECK_DM_MACHINE_POLICY_SHA256:cfg.policy,HOOPCHECK_DM_MACHINE_MODEL_SHA256:cfg.model,
 HOOPCHECK_DM_MACHINE_CLASSIFIER_KEY_SHA256:cfg.keyDigest,HOOPCHECK_DM_MACHINE_CLASSIFIER_PUBLIC_KEY:publicKey.export({type:"spki",format:"pem"})};
const bundle=issueDmMachineCapabilityBundle({key,origin:preview,permit:cap.permit,attachment:cap.attachment,now,expires:cap.expires});
const owner=id(10),path=id(11)+"/"+owner+"/"+cap.attachment+"/tiny.png";
const claim={state:"claimed",evidence_contract:"immutable-dm-v2",attachment_id:cap.attachment,scan_id:scan,kind:"photo",owner_id:owner,
 storage_path:path,source_id:object.id,source_version:object.version,rendition_path:null,rendition_id:null,rendition_version:null,size_bytes:raw.length,duration_seconds:null,
 expires_at:new Date(ctx.expires).toISOString(),challenge:ctx.challenge};
const proof={capability_id:cap.permit,attachment_id:cap.attachment,scan_id:scan,slot:"source",object_id:object.id,version:object.version,
 mime:object.mime,size:object.size,sha256:object.sha256,epoch:object.read_epoch,permit_id:object.read_receipt_id,permit_state:"confirmed",bucket:"hoop-dm-media",owner_id:owner,path};
const normalized={permit_id:cap.permit,attachment_id:cap.attachment,scan_id:scan,...object};
const makeFixture=({read=proof,committed=normalized,finishCtx=ctx}={})=>{
 const calls=[];let dbCount=0,reads=0;
 const factory=()=>{dbCount++;return {rpc:async(name,args)=>{calls.push([name,args]);const data={hoop_dm_backend_machine_claim:claim,
  hoop_dm_backend_machine_read_proof:committed,hoop_dm_backend_machine_confirm:true,hoop_dm_backend_machine_begin_finish:finishCtx,
  hoop_dm_backend_machine_complete_finish:args.p_decision??"held"}[name];return {data,error:null};}};};
 const reader=async(scope)=>{reads++;assert.equal(scope.attachment_id,cap.attachment);assert.equal(scope.object_id,object.id);return {proof:read,bytes:Buffer.from(raw)};};
 const req=(phase,body,changeEnv=env)=>handleBackendCertifiedDmBroker(new Request(preview+"/api/internal/dm-media-machine-backend",{method:"POST",headers:{authorization:"Bearer "+bundle.tokens[phase],"content-type":"application/json"},body:JSON.stringify(body)}),changeEnv,factory,reader,()=>now);
 return {calls,factory,reader,req,dbCount:()=>dbCount,reads:()=>reads};
};
test("default-dark, wrong project/deployment/attachment, old lane and key reuse all stop before privileged work",async()=>{
 const f=makeFixture();
 for(const delta of [{HOOPCHECK_DM_MACHINE_BACKEND_ENABLED:"false"},{VERCEL_TARGET_ENV:"production"},{NEXT_PUBLIC_SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co"},{HOOPCHECK_DM_MACHINE_BACKEND_ATTACHMENT_ID:id(99)},
  {HOOPCHECK_DM_MACHINE_BROKER_ENABLED:"true"},{HOOPCHECK_DM_MACHINE_CAPABILITY_KEY:env.HOOPCHECK_DM_MACHINE_BACKEND_CAPABILITY_KEY},{HOOPCHECK_DM_MACHINE_BACKEND_PROVIDER_PROOF_SHA256:undefined}]){
  assert.ok([401,404].includes((await f.req("claim",{}, {...env,...delta})).status));
 }
 assert.equal(f.dbCount(),0);assert.equal(f.reads(),0);
});
test("bytes only leave server after its own digest plus exact committed proof, no secret in response",async()=>{
 const good=makeFixture();const response=await good.req("claim",{});assert.equal(response.status,200);
 assert.equal(response.state.backend_read.bytes_b64,raw.toString("base64"));assert.equal(response.state.backend_read.sha256,sha(raw));assert.equal(good.calls.length,2);
 for(const f of [makeFixture({read:{...proof,sha256:sha("bad")}}),makeFixture({committed:{...normalized,read_epoch:"4"}}),makeFixture({committed:null})]){
  const denied=await f.req("claim",{});assert.equal(denied.status,409);assert.deepEqual(denied.state,{state:"held"});
 }
});
test("worker actual reviewed scanner over fallback transport sees exact certified bytes and no provider token",async()=>{
 const f=makeFixture();
 const transport=createIsolatedDmBackendHttpsMachineTransport({enabled:true,origin:preview,capabilities:bundle.tokens,now:()=>now,fetchImpl:async(url,init)=>{
  const result=await handleBackendCertifiedDmBroker(new Request(url,init),env,f.factory,f.reader,()=>now);
  const response=new Response(JSON.stringify(result.state),{status:result.status,headers:{"content-type":"application/json"}});
  Object.defineProperty(response,"url",{value:url});return response;}});
 const approval={scope:"private-dm-local",policy_sha256:cfg.policy,model_sha256:cfg.model,public_key_sha256:cfg.keyDigest,public_key_pem:env.HOOPCHECK_DM_MACHINE_CLASSIFIER_PUBLIC_KEY};
 const decision=await scanOverIsolatedDmBackendHttps(cap.attachment,{runScan:runPrivateDmMediaScan,approval,transport,now:()=>now,
  classifyLocal:async r=>{assert.equal(r.objects[0].bytes.toString(),raw.toString());assert.equal(r.objects[0].identity.sha256,object.sha256);return signed();}});
 assert.equal(decision,"clean");assert.equal(f.reads(),1);assert.equal(f.calls.length,5);
 assert.equal(await transport.claim(cap.attachment),null);
});

import {createDmMachineBackendVersionReader} from "../lib/server/dm-machine-backend-version-reader.mjs";
test("actual reviewed backend exact-version reader through broker and scanner: fixed INFO/GET then consume before bytes",async()=>{
 const f=makeFixture();const events=[];
 const reservation={...proof,peer_id:id(12),conversation_id:id(11),kind:"photo",expectedSize:raw.length,maxBytes:4096,expected_sha256:sha(raw),
  expires:ctx.expires,state:"claimed",archived_at:null,is_delete_marker:false,is_versioned:false,public:false,etag:'"fixture"',
  fence:id(13),permit_state:"reserved",permit_expires_at:now+20000,sha256:null};
 const read=createDmMachineBackendVersionReader({enabled:true,projectOrigin:env.NEXT_PUBLIC_SUPABASE_URL,now:()=>now,
  beginExact:async scope=>{assert.equal(scope.capability_id,cap.permit);events.push("reserve");return reservation;},
  completeExact:async req=>{assert.equal(req.sha256,sha(raw));events.push("consume");return {...reservation,permit_state:"confirmed",sha256:req.sha256};},
  retireExact:async()=>{events.push("retire");},
  fetchStorage:async(url,init)=>{
   assert.equal(init.redirect,"error");const u=new URL(url);assert.equal(u.origin,env.NEXT_PUBLIC_SUPABASE_URL);assert.equal(u.searchParams.get("versionId"),object.version);
   const info=u.pathname.includes("/info/");events.push(info?"exact info":"exact bytes");
   const res=info?new Response(JSON.stringify({id:object.id,name:path,version:object.version,bucket_id:"hoop-dm-media",archived_at:null,is_delete_marker:false,is_versioned:false,size:raw.length,content_type:"image/png",etag:'"fixture"',content_encoding:null}),{headers:{"content-type":"application/json"}}):
    new Response(raw,{headers:{"content-type":"image/png","content-length":String(raw.length),etag:'"fixture"'}});
   Object.defineProperty(res,"url",{value:url});return res;
  }});
 const transport=createIsolatedDmBackendHttpsMachineTransport({enabled:true,origin:preview,capabilities:bundle.tokens,now:()=>now,fetchImpl:async(url,init)=>{
  const r=await handleBackendCertifiedDmBroker(new Request(url,init),env,f.factory,(scope)=>read({capability_id:scope.permit_id,attachment_id:scope.attachment_id,scan_id:scope.scan_id}),()=>now);
  if(r.state.backend_read)assert.deepEqual(events,["reserve","exact info","exact bytes","consume"]);
  const response=new Response(JSON.stringify(r.state),{status:r.status,headers:{"content-type":"application/json"}});
  Object.defineProperty(response,"url",{value:url});return response;}});
 const approval={scope:"private-dm-local",policy_sha256:cfg.policy,model_sha256:cfg.model,public_key_sha256:cfg.keyDigest,public_key_pem:env.HOOPCHECK_DM_MACHINE_CLASSIFIER_PUBLIC_KEY};
 const decision=await scanOverIsolatedDmBackendHttps(cap.attachment,{runScan:runPrivateDmMediaScan,approval,transport,now:()=>now,
  classifyLocal:async r=>{assert.equal(r.objects[0].identity.sha256,sha(raw));return signed();}});
 assert.equal(decision,"clean");
});

import {deflateSync} from "node:zlib";
function png(rgb){
 const chunk=(name,data)=>{
  const part=Buffer.concat([Buffer.from(name),data]);let crc=0xffffffff;
  for(const byte of part){crc^=byte;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}
  const length=Buffer.alloc(4),check=Buffer.alloc(4);length.writeUInt32BE(data.length);check.writeUInt32BE((crc^0xffffffff)>>>0);
  return Buffer.concat([length,part,check]);
 };
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(1);ihdr.writeUInt32BE(1,4);ihdr[8]=8;ihdr[9]=2;
 return Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),chunk("IHDR",ihdr),chunk("IDAT",deflateSync(Buffer.from([0,...rgb]),{level:9})),chunk("IEND",Buffer.alloc(0))]);
}
test("wrong same-length valid synthetic PNG at same exact path/version cannot commit or release bytes",async()=>{
 const approved=raw,replacement=png([0,255,0]);assert.equal(approved.length,replacement.length);
 assert.notEqual(sha(approved),sha(replacement));
 const fixtureClaim={...claim,size_bytes:approved.length};
 const f=makeFixture();let realCommits=0,retires=0;
 const p={...proof,peer_id:id(12),conversation_id:id(11),kind:"photo",expectedSize:approved.length,size:approved.length,maxBytes:4096,expected_sha256:sha(approved),
 expires:ctx.expires,state:"claimed",archived_at:null,is_delete_marker:false,is_versioned:false,public:false,etag:'"fixture"',
 fence:id(13),permit_state:"reserved",permit_expires_at:now+20000,sha256:null};
 const read=createDmMachineBackendVersionReader({enabled:true,projectOrigin:env.NEXT_PUBLIC_SUPABASE_URL,now:()=>now,
  beginExact:async()=>p,completeExact:async x=>{
   // Exact protected fixture pin, same check as production route adapter.
   if(x.sha256!==sha(approved))return null;
   realCommits++;return {...p,permit_state:"confirmed",sha256:x.sha256};
  },retireExact:async()=>{retires++;},
  fetchStorage:async url=>{
   const info=url.includes("/info/");const res=info?new Response(JSON.stringify({id:object.id,name:path,version:object.version,bucket_id:"hoop-dm-media",archived_at:null,is_delete_marker:false,is_versioned:false,size:replacement.length,content_type:"image/png",etag:'"fixture"',content_encoding:null}),{headers:{"content-type":"application/json"}}):
    new Response(replacement,{headers:{"content-type":"image/png","content-length":String(replacement.length),etag:'"fixture"'}});
   Object.defineProperty(res,"url",{value:url});return res;}});
 const factory=()=>({rpc:async(name,args)=>name==="hoop_dm_backend_machine_claim"?{data:fixtureClaim,error:null}:f.factory().rpc(name,args)});
 const result=await handleBackendCertifiedDmBroker(new Request(preview+"/api/internal/dm-media-machine-backend",{method:"POST",headers:{authorization:"Bearer "+bundle.tokens.claim,"content-type":"application/json"},body:"{}"}),
  {...env,HOOPCHECK_DM_MACHINE_BACKEND_FIXTURE_SHA256:sha(approved)},factory,scope=>read({capability_id:scope.permit_id,attachment_id:scope.attachment_id,scan_id:scope.scan_id}),()=>now);
 assert.equal(result.status,409);assert.deepEqual(result.state,{state:"held"});assert.equal(realCommits,0);assert.equal(retires,1);
});

import {createDmBackendOidcMachineWorker} from "../lib/hoopchat/private-dm-backend-https-transport.mjs";
import {verifyDmMachineOidcAdmission} from "../lib/server/dm-machine-oidc-admission.mjs";
import {dmOidcTarget,dmOidcPhaseBinding,requestDmWorkerOidcToken} from "../lib/hoopchat/dm-machine-oidc-contract.mjs";
const rsa=generateKeyPairSync("rsa",{modulusLength:2048});
const revision="f".repeat(40),runId="123456789",target=dmOidcTarget("isolated",preview);
const oidcEnv={...env,HOOPCHECK_DM_MACHINE_BACKEND_CAPABILITY_KEY:undefined,HOOPCHECK_DM_MACHINE_BACKEND_OIDC_ENABLED:"true",HOOPCHECK_DM_MACHINE_OIDC_REVISION:revision,VERCEL_GIT_COMMIT_SHA:revision};
process.env.HOOPCHECK_DM_MACHINE_WORKER_ORIGIN=preview;
const baseClaims=(t=target,tNow=now)=>({iss:"https://token.actions.githubusercontent.com",aud:t.audience,sub:"repo:jacoriejay-afk/Hoopcheck:environment:"+t.environment,repository:"jacoriejay-afk/Hoopcheck",repository_owner:"jacoriejay-afk",repository_id:"1398296057",repository_owner_id:"336123767",environment:t.environment,ref:"refs/heads/main",ref_type:"branch",event_name:"workflow_dispatch",runner_environment:"github-hosted",actor:"jacoriejay-afk",actor_id:"336123767",run_attempt:"1",run_id:runId,workflow_ref:"jacoriejay-afk/Hoopcheck/.github/workflows/dm-media-scan-worker.yml@refs/heads/main",workflow_sha:revision,sha:revision,jti:"one-public-proof",iat:Math.floor(tNow/1000)-1,nbf:Math.floor(tNow/1000)-1,exp:Math.floor(tNow/1000)+120});
function jwt(claims=baseClaims(),key=rsa.privateKey){const enc=x=>Buffer.from(JSON.stringify(x)).toString("base64url"),input=enc({alg:"RS256",kid:"test-rsa-key"})+"."+enc(claims);return input+"."+sign("RSA-SHA256",Buffer.from(input),key).toString("base64url")}
function ghFixture(t=target,bad=""){
 let calls=0;
 const user={id:336123767,type:"User"},repo={id:1398296057,owner:user};
 const fetchImpl=async url=>{calls++;let v;
  if(url==="https://token.actions.githubusercontent.com/.well-known/jwks")v={keys:[{...rsa.publicKey.export({format:"jwk"}),kid:"test-rsa-key",alg:"RS256",use:"sig"}]};
  else if(url.endsWith("/deployment-branch-policies"))v={total_count:1,branch_policies:[{name:bad==="branch"?"other":"main",type:"branch"}]};
  else if(url.endsWith("/approvals"))v=bad==="review"?[]:[{state:"approved",user,environments:[{id:t.environmentId,name:t.environment}]}];
  else if(url.endsWith("/jobs?filter=latest&per_page=2"))v={total_count:1,jobs:[{name:"scan",status:bad==="job"?"completed":"in_progress",head_sha:revision,run_id:runId}]};
  else if(url.includes("/environments/"))v={id:t.environmentId,name:t.environment,can_admins_bypass:bad==="bypass",deployment_branch_policy:{custom_branch_policies:true,protected_branches:false},protection_rules:[{type:"required_reviewers",prevent_self_review:false,reviewers:[{type:"User",reviewer:user}]},{type:"branch_policy"}]};
  else if(url.endsWith("/actions/runs/"+runId))v={id:runId,run_attempt:1,status:"in_progress",event:"workflow_dispatch",path:".github/workflows/dm-media-scan-worker.yml",head_sha:revision,head_branch:"main",repository:repo,head_repository:repo,actor:user,triggering_actor:user};
  else throw Error("unexpected request");
  const response=new Response(JSON.stringify(v),{status:200,headers:{"content-type":"application/json"}});Object.defineProperty(response,"url",{value:url});return response;
 };return {fetchImpl,calls:()=>calls}
}
const oidcToken=jwt(),approval={scope:"private-dm-local",policy_sha256:cfg.policy,model_sha256:cfg.model,public_key_sha256:cfg.keyDigest,public_key_pem:env.HOOPCHECK_DM_MACHINE_CLASSIFIER_PUBLIC_KEY};
test("actual immutable scanner + existing backend broker over protected GitHub OIDC: no worker DB, service or HMAC key",async()=>{
 const f=makeFixture(),gh=ghFixture();const sqlHashes=[];
 const factory=()=>({rpc:async(name,args)=>{if(args.p_token_sha256)sqlHashes.push(args.p_token_sha256);return f.factory().rpc(name,args)}});
 const worker=createDmBackendOidcMachineWorker({enabled:true,target:"isolated",origin:preview,permit:cap.permit,attachment:cap.attachment,revision,token:oidcToken,approval,now:()=>now,classifyLocal:async request=>{
   assert.equal(request.objects[0].identity.sha256,sha(raw));return signed();
 },fetchImpl:async(url,init)=>{
   assert.equal(init.headers.apikey,undefined);assert.equal(init.headers.Authorization,undefined);assert.equal(init.headers["x-hoopcheck-dm-oidc"],oidcToken);
   const r=await handleBackendCertifiedDmBroker(new Request(url,init),oidcEnv,factory,f.reader,()=>now,gh.fetchImpl);
   const response=new Response(JSON.stringify(r.state),{status:r.status,headers:{"content-type":"application/json"}});Object.defineProperty(response,"url",{value:url});return response;
 }});
 assert(worker);assert(!JSON.stringify(worker.proof).includes(oidcToken));assert.equal(new Set(Object.values(worker.proof.hashes)).size,3);
 assert.equal(await worker.run(),"clean");assert.equal(await worker.run(),"held");
 assert.deepEqual(sqlHashes,[worker.proof.hashes.claim,worker.proof.hashes.confirm,worker.proof.hashes.finish]);assert.equal(f.reads(),1);assert(gh.calls()>0);
});
test("wrong OIDC signature, revision, actor, missing protection/approval, canceled job all deny before privileged work",async()=>{
 const make=(token=oidcToken)=>new Request(preview+"/api/internal/dm-media-machine-backend",{method:"POST",headers:{"x-hoopcheck-dm-oidc":token,"content-type":"application/json","x-hoopcheck-dm-permit":cap.permit,"x-hoopcheck-dm-attachment":cap.attachment,"x-hoopcheck-dm-phase":"claim"},body:"{}"});
 const different=generateKeyPairSync("rsa",{modulusLength:2048}).privateKey;
 for(const [token,bad] of [[jwt(baseClaims(),different),""],[jwt({...baseClaims(),sha:"1".repeat(40)}),""],[jwt({...baseClaims(),actor_id:"1"}),""],[oidcToken,"review"],[oidcToken,"bypass"],[oidcToken,"branch"],[oidcToken,"job"]]){
  const f=makeFixture();assert.equal((await handleBackendCertifiedDmBroker(make(token),oidcEnv,f.factory,f.reader,()=>now,ghFixture(target,bad).fetchImpl)).status,401);assert.equal(f.dbCount(),0);assert.equal(f.reads(),0)
 }
});
test("production-intended OIDC auth contract validates exact production env but current synthetic data route stays dark",async()=>{
 const t=dmOidcTarget("production","https://hoopcheck.online"),token=jwt(baseClaims(t));const req=new Request(t.audience,{method:"POST",headers:{"x-hoopcheck-dm-oidc":token,"x-hoopcheck-dm-permit":cap.permit,"x-hoopcheck-dm-attachment":cap.attachment,"x-hoopcheck-dm-phase":"claim"}});
 assert.equal((await verifyDmMachineOidcAdmission(req,{target:"production",origin:t.origin,revision,now:()=>now,fetchImpl:ghFixture(t).fetchImpl}))?.phase,"claim");
 assert.equal(dmOidcPhaseBinding(token,{target:"isolated",origin:preview,revision,permit:cap.permit,attachment:cap.attachment,phase:"claim",now}),null);
 const f=makeFixture();assert.equal((await handleBackendCertifiedDmBroker(req,{...oidcEnv,VERCEL_ENV:"production",VERCEL_TARGET_ENV:"production",NEXT_PUBLIC_SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co"},f.factory,f.reader,()=>now,ghFixture(t).fetchImpl)).status,404);assert.equal(f.dbCount(),0);
});
test("invalid local classifier approval and missing deployment revision deny before claim",async()=>{
 const worker=createDmBackendOidcMachineWorker({enabled:true,target:"isolated",origin:preview,permit:cap.permit,attachment:cap.attachment,revision,token:oidcToken,approval:{},classifyLocal:async()=>{throw Error("not called")},now:()=>now,fetchImpl:async()=>{throw Error("not called")}});
 assert.equal(await worker.run(),"held");assert.equal(backendCertifiedDmConfiguration({...oidcEnv,VERCEL_GIT_COMMIT_SHA:"1".repeat(40)}),null);
 assert.equal(backendCertifiedDmConfiguration({...oidcEnv,HOOPCHECK_DM_MACHINE_BACKEND_CAPABILITY_KEY:key.toString("base64url")}),null);
 assert.equal(await requestDmWorkerOidcToken({enabled:true,target:"isolated",origin:preview,env:{},fetchImpl:async()=>{throw Error("not called")}}),null);
});

import {classifyDmMachineOidcHeader,DM_MACHINE_OIDC_PATH} from "../lib/server/dm-machine-oidc-header.mjs";
test("actual Request headers: exact route-only OIDC, no mixed or duplicate token, old HMAC stays separate",async()=>{
 const url=preview+DM_MACHINE_OIDC_PATH,header={"x-hoopcheck-dm-oidc":oidcToken};
 const candidate=new Request(url,{method:"POST",headers:header});assert.equal(classifyDmMachineOidcHeader(candidate,DM_MACHINE_OIDC_PATH).state,"candidate");
 for(const req of [new Request(url,{method:"POST",headers:{...header,authorization:"Bearer "+oidcToken}}),new Request(url,{method:"POST",headers:{...header,cookie:"sb-any-auth-token=held"}}),new Request(url,{method:"GET",headers:header}),new Request(preview+"/api/other",{method:"POST",headers:header}),new Request(url+"?x=1",{method:"POST",headers:header}),new Request(url,{method:"POST",headers:{"x-hoopcheck-dm-oidc":"Bearer "+oidcToken}}),new Request(url,{method:"POST",headers:{"x-hoopcheck-dm-oidc":""}})]){
  assert.equal(classifyDmMachineOidcHeader(req,new URL(req.url).pathname).state,"reject");
 }
 const duplicate=new Headers(header);duplicate.append("x-hoopcheck-dm-oidc",oidcToken);assert.equal(classifyDmMachineOidcHeader(new Request(url,{method:"POST",headers:duplicate}),DM_MACHINE_OIDC_PATH).state,"reject");
 const hmac=new Request(url,{method:"POST",headers:{authorization:"Bearer "+bundle.tokens.claim},"body":"{}"});assert.equal(classifyDmMachineOidcHeader(hmac,DM_MACHINE_OIDC_PATH).state,"absent");
 const f=makeFixture();const mixed=new Request(url,{method:"POST",headers:{...header,authorization:"Bearer "+bundle.tokens.claim,"content-type":"application/json"},body:"{}"});
 assert.equal((await handleBackendCertifiedDmBroker(mixed,env,f.factory,f.reader,()=>now)).status,401);assert.equal(f.dbCount(),0);
 const wrong=new Request(url,{method:"POST",headers:{authorization:"Bearer "+oidcToken,"content-type":"application/json","x-hoopcheck-dm-permit":cap.permit,"x-hoopcheck-dm-attachment":cap.attachment,"x-hoopcheck-dm-phase":"claim"},body:"{}"});
 assert.equal((await handleBackendCertifiedDmBroker(wrong,oidcEnv,f.factory,f.reader,()=>now,ghFixture().fetchImpl)).status,401);assert.equal(f.dbCount(),0);
});
