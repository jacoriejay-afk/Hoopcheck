import test from "node:test";
import assert from "node:assert/strict";
import {createHash,generateKeyPairSync,sign} from "node:crypto";
import {runPrivateDmMediaScan,openIsolatedDmScanTransport,DM_IMMUTABLE_LOGIN_CHECK_SQL,DM_IMMUTABLE_SCAN_LOGIN,DM_IMMUTABLE_SCAN_ROLE,DM_ISOLATED_SCAN_DB_HOST,DM_ISOLATED_SCAN_DB_USER} from "../lib/hoopchat/private-dm-machine-worker.mjs";
const h=b=>createHash("sha256").update(b).digest("hex");
const id=n=>"00000000-0000-0000-0000-"+String(n).padStart(12,"0");
const clock=Date.parse("2026-12-24T14:00:00Z");
function harness(kind="photo",rendition=false){
 // Disposable in-memory review fixtures only. No real account, upload,
 // classifier, provider or database. This key is never an approved host key.
 const {privateKey,publicKey}=generateKeyPairSync("ed25519");
 const approval={scope:"private-dm-local",policy_sha256:"a".repeat(64),model_sha256:"b".repeat(64),
 public_key_pem:publicKey.export({type:"spki",format:"pem"}),public_key_sha256:h(publicKey.export({type:"spki",format:"der"}))};
 const claim={state:"claimed",evidence_contract:"immutable-dm-v2",attachment_id:id(1),scan_id:id(2),owner_id:id(3),kind,
 storage_path:id(4)+"/"+id(3)+"/"+id(1)+"/media.bin",source_id:id(5),source_version:"version-a",
 rendition_path:rendition?id(4)+"/"+id(3)+"/"+id(1)+"/rendition.bin":null,rendition_id:rendition?id(6):null,
 rendition_version:rendition?"version-b":null,size_bytes:4,expires_at:new Date(clock+300000).toISOString()};
 const logs={claim:0,reads:0,classify:0,finish:[]};
 const transport={claim:async()=>{logs.claim++;return claim},finish:async x=>{logs.finish.push(x);return true}};
 const mime=kind==="photo"?"image/jpeg":kind==="voice"?"audio/mp4":"video/mp4";
 const readExact=async x=>{logs.reads++;return {...x,size:4,mime,bytes:Buffer.from("demo")}};
 const makeReceipt=(x,alter=()=>{})=>{
  const receipt={scope:x.scope,policy_sha256:x.policy_sha256,model_sha256:x.model_sha256,attachment_id:x.attachment_id,
   scan_id:x.scan_id,challenge:x.challenge,objects:x.objects.map(o=>({...o.identity,decoded_all:true,
    visual:kind==="voice"?"not_applicable":"clear",audio:kind==="photo"?"not_applicable":"clear"}))};
  alter(receipt);
  return {receipt,signature:sign(null,Buffer.from(JSON.stringify(receipt)),privateKey).toString("base64")};
 };
 const deps={approval,transport,readExact,classifyLocal:async x=>{logs.classify++;return makeReceipt(x)},nonce:()=>"c".repeat(64),now:()=>clock};
 return {claim,logs,deps,makeReceipt,run:()=>runPrivateDmMediaScan(id(1),deps)};
}
test("unconfigured or unapproved worker never claims or reads",async()=>{
 for(const patch of [{approval:null},{readExact:null},{classifyLocal:null},{approval:{scope:"public"}}]){
  const t=harness();Object.assign(t.deps,patch);assert.equal(await t.run(),"held");assert.equal(t.logs.claim,0);
 }
});
test("one full signed local receipt, both immutable inputs, one finish",async()=>{
 const t=harness("photo",true);assert.equal(await t.run(),"clean");assert.equal(t.logs.reads,2);
 assert.equal(t.logs.finish.length,1);assert.equal(t.logs.finish[0].attachment_id,id(1));assert.match(t.logs.finish[0].evidence_sha256,/^[0-9a-f]{64}$/);
 assert.equal(Object.hasOwn(t.logs.finish[0],"bytes"),false);
});
test("a foreign or unsafe source path never reaches the reader",async()=>{
 for(const bad of ["https://evil/secret","../x",id(4)+"/"+id(99)+"/"+id(1)+"/media.jpg",id(4)+"/"+id(3)+"/"+id(1)+"/m%2F.jpg"]){
  const t=harness();t.claim.storage_path=bad;assert.equal(await t.run(),"held");assert.equal(t.logs.reads,0);
 }
});
test("foreign owner, changed object ID or version, and contradictory length hold before classifier",async()=>{
 for(const patch of [{owner_id:id(90)},{object_id:id(91)},{version:"wrong"},{size:5},{mime:"application/octet-stream"}]){
  const t=harness(),orig=t.deps.readExact;t.deps.readExact=async x=>({...await orig(x),...patch});
  assert.equal(await t.run(),"held");assert.equal(t.logs.classify,0);assert.equal(t.logs.finish.length,0);
 }
});
test("missing or tampered signature cannot finalize",async()=>{
 const t=harness();t.deps.classifyLocal=async x=>{const r=t.makeReceipt(x);r.receipt.objects[0].visual="flagged";return r};
 assert.equal(await t.run(),"held");assert.equal(t.logs.finish.length,0);
});
test("signed foreign scan, policy, model, challenge and altered digest cannot clear",async()=>{
 for(const alter of [r=>r.scan_id=id(9),r=>r.policy_sha256="d".repeat(64),r=>r.model_sha256="e".repeat(64),
 r=>r.challenge="d".repeat(64),r=>r.objects[0].sha256="d".repeat(64)]){
  const t=harness();t.deps.classifyLocal=async x=>t.makeReceipt(x,alter);assert.equal(await t.run(),"held");assert.equal(t.logs.finish.length,0);
 }
});
test("unscanned or missing rendition cannot be cleared",async()=>{
 const t=harness("photo",true);t.deps.classifyLocal=async x=>t.makeReceipt(x,r=>r.objects.pop());
 assert.equal(await t.run(),"held");assert.equal(t.logs.finish.length,0);
});
test("incomplete coverage finishes held; real signed flag rejects",async()=>{
 for(const [visual,decoded_all,expected] of [["incomplete",true,"held"],["clear",false,"held"],["flagged",true,"rejected"]]){
  const t=harness();t.deps.classifyLocal=async x=>t.makeReceipt(x,r=>Object.assign(r.objects[0],{visual,decoded_all}));
  assert.equal(await t.run(),expected);assert.equal(t.logs.finish[0].decision,expected);
 }
});
test("voice cannot claim no-audio; video must attest audio clean or absent",async()=>{
 const t=harness("voice");t.deps.classifyLocal=async x=>t.makeReceipt(x,r=>r.objects[0].audio="no_audio");
 assert.equal(await t.run(),"held");assert.equal(t.logs.finish.length,0);
 const v=harness("video");v.deps.classifyLocal=async x=>v.makeReceipt(x,r=>r.objects[0].audio="not_applicable");
 assert.equal(await v.run(),"held");assert.equal(v.logs.finish.length,0);
 const silent=harness("video");silent.deps.classifyLocal=async x=>silent.makeReceipt(x,r=>r.objects[0].audio="no_audio");
 assert.equal(await silent.run(),"clean");
});
test("expired claim before finish and ambiguous finish do not retry",async()=>{
 const t=harness();let n=clock;t.deps.now=()=>n;t.deps.classifyLocal=async x=>{n+=300000;return t.makeReceipt(x)};
 assert.equal(await t.run(),"held");assert.equal(t.logs.finish.length,0);
 const u=harness();u.deps.transport.finish=async x=>{u.logs.finish.push(x);throw Error("unknown")};
 assert.equal(await u.run(),"held");assert.equal(u.logs.finish.length,1);
});
test("owned classifier byte copies wiped even on error",async()=>{
 const t=harness();let ref;t.deps.classifyLocal=async x=>{ref=x.objects[0].bytes;throw Error("decoder failed")};
 assert.equal(await t.run(),"held");assert.ok(ref);assert.deepEqual([...ref],[0,0,0,0]);assert.equal(t.logs.finish.length,0);
});

const isolatedUrl="postgresql://"+DM_ISOLATED_SCAN_DB_USER+":fixture@"+DM_ISOLATED_SCAN_DB_HOST+":5432/postgres";
const exactLogin={login_role:DM_IMMUTABLE_SCAN_LOGIN,effective_role:DM_IMMUTABLE_SCAN_LOGIN,limited_login:true,
 exact_membership:true,no_direct_rpc:true,no_direct_rows:true,no_extra_application_access:true,exact_executor_rpcs:true};
test("isolated transport refuses every other host/role, direct/transaction and defaults off",async()=>{
 let calls=0;const factory=()=>{calls++;throw Error("unexpected")};
 assert.equal(await openIsolatedDmScanTransport("irrelevant",{dbFactory:factory}),null);
 for(const url of [
  "postgres://postgres:fake@db.oibsppyngtbfaitlxlvl.supabase.co:5432/postgres",
  isolatedUrl.replace(DM_ISOLATED_SCAN_DB_USER,"postgres.oibsppyngtbfaitlxlvl"),
  isolatedUrl.replace("oibsppyngtbfaitlxlvl","ucbdceaieyenljcwlhnj"),
  isolatedUrl.replace(DM_ISOLATED_SCAN_DB_HOST,"aws-0-ap-northeast-2.pooler.supabase.com"),
  isolatedUrl.replace(DM_ISOLATED_SCAN_DB_HOST,"db.oibsppyngtbfaitlxlvl.supabase.co"),
  isolatedUrl.replace(":5432",":6543"),isolatedUrl.replace(":5432",""),isolatedUrl+"?sslmode=disable",
  isolatedUrl+"#elsewhere",isolatedUrl.replace(":fixture@",":@"),"http://"+DM_ISOLATED_SCAN_DB_HOST]){
  await assert.rejects(openIsolatedDmScanTransport(url,{enabled:true,dbFactory:factory}));
 }
 assert.equal(calls,0);
});
test("isolated transport verifies restricted login and effective role for every exact claim and finish",async()=>{
 const calls=[],dbFactory=opts=>{assert.equal(opts.ssl,"verify-full");assert.equal(opts.host,DM_ISOLATED_SCAN_DB_HOST);
  assert.equal(opts.port,5432);assert.equal(opts.user,DM_ISOLATED_SCAN_DB_USER);assert.equal(opts.prepare,false);
  return {
  begin:async fn=>fn({unsafe:async(q,params)=>{
   calls.push([q,params]);if(q===DM_IMMUTABLE_LOGIN_CHECK_SQL)return [{...exactLogin}];
   if(q.startsWith("SELECT current_user"))return [{effective_role:DM_IMMUTABLE_SCAN_ROLE}];
   if(q.includes("claim_dm_media_scan"))return [{claim:{state:"held"}}];
   if(q.includes("finish_dm_media_scan"))return [{finished:true}];
   return [];
  }}),end:async()=>{}
 }};
 const t=await openIsolatedDmScanTransport(isolatedUrl,{enabled:true,dbFactory});
 assert.deepEqual(await t.claim(id(1)),{state:"held"});
 assert.equal(await t.finish({attachment_id:id(1),scan_id:id(2),decision:"held",evidence_sha256:"a".repeat(64)}),true);
 assert.equal(calls.filter(c=>c[0]===DM_IMMUTABLE_LOGIN_CHECK_SQL).length,2);
 assert.equal(calls.filter(c=>c[0].startsWith("SELECT current_user")).length,2);
 assert.deepEqual(calls.at(-1)[1],[id(1),id(2),"a".repeat(64),"held","immutable-dm-v2"]);
});
test("missing role properties, unsafe grants or wrong identity stop before role elevation or RPC",async()=>{
 for(const patch of [{login_role:"postgres"},{effective_role:"postgres"},{limited_login:false},{exact_membership:false},
  {no_direct_rpc:false},{no_direct_rows:false},{no_extra_application_access:false},{no_extra_application_access:null},{no_extra_application_access:undefined},{exact_executor_rpcs:false},{exact_executor_rpcs:null}]){
  const calls=[],t=await openIsolatedDmScanTransport(isolatedUrl,{enabled:true,dbFactory:()=>({
   begin:fn=>fn({unsafe:async q=>{calls.push(q);return q===DM_IMMUTABLE_LOGIN_CHECK_SQL?[{...exactLogin,...patch}]:[]}}),end:async()=>{}})});
  await assert.rejects(t.claim(id(1)));
  assert.equal(calls.some(q=>q.startsWith("SET LOCAL ROLE")||q.includes("scan_v2($")),false);
 }
});
test("wrong effective role blocks RPC before data access",async()=>{
 let invoked=false;
 const t=await openIsolatedDmScanTransport(isolatedUrl,{enabled:true,dbFactory:()=>({
 begin:fn=>fn({unsafe:async q=>{if(q===DM_IMMUTABLE_LOGIN_CHECK_SQL)return [{...exactLogin}];
 if(q.startsWith("SELECT current_user"))return [{effective_role:"postgres"}];
 if(q.includes("scan_v2($"))invoked=true;return []}}),end:async()=>{}})});
 await assert.rejects(t.claim(id(1)));assert.equal(invoked,false);
});

test("legacy claim without immutable contract never reaches private reader or classifier",async()=>{const t=harness();delete t.claim.evidence_contract;assert.equal(await t.run(),"held");assert.equal(t.logs.reads,0);assert.equal(t.logs.classify,0);assert.equal(t.logs.finish.length,0);});
