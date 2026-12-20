import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {execFileSync} from "node:child_process";
import {mkdtemp,readFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {runReviewedDirectReel,validateDirectReelLease} from "../lib/hoopreels/direct-reviewed-worker.mjs";
import {createReviewedReelProvider,validateReelLease} from "../lib/hoopreels/reviewed-media-worker.mjs";
import {isolatedProjectOrigin,isolatedProjectRef} from "../lib/server/isolated-worker-project.mjs";

const reelId="86f13236-c527-4590-aced-2b2f6a9d8063",owner="a5b654a0-58a8-4b73-a002-800ff012ba44";
const draft="d0a7306f-34aa-498d-b1a2-08178f310e91",objectId="2f7beccd-4498-4ab8-830a-37ad1e4a2ad5",fence="3f7beccd-4498-4ab8-830a-37ad1e4a2ad5";
const store="hoopreels-private-drafts",uploadId="testUpload123",assetId="testAsset123",playbackId="testPlayback123",modId="testModeration123";
const hash=b=>createHash("sha256").update(b).digest("hex");
const key="e30."+Buffer.from(JSON.stringify({ref:isolatedProjectRef,role:"service_role"})).toString("base64url")+".synthetic";
function environment(){
 return {MUX_TOKEN_ID:"syntheticToken",MUX_TOKEN_SECRET:"syntheticSecret",HOOPREELS_ISOLATED_APPROVED_MUX_ENVIRONMENT_ID:"FixtureTestEnv",HOOPREELS_DIRECT_MUX_BUDGET_APPROVED:"true",HOOPREELS_ISOLATED_APPROVED_DIRECT_REEL_ID:reelId,HOOPREELS_DIRECT_REVIEWED_WORKER_ENABLED:"true",HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED:"true",HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED:"true",
 NEXT_PUBLIC_SUPABASE_URL:isolatedProjectOrigin,HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL:isolatedProjectOrigin,HOOPCHECK_ISOLATED_ACCEPTANCE_PROJECT_REF:isolatedProjectRef,SUPABASE_SERVICE_ROLE_KEY:key};
}
function fixture(bytes){
 const row={state:"claimed",source_kind:"direct_draft",post_id:reelId,owner_id:owner,draft_id:draft,fence,source_id:objectId,
  source_reference:store+"/"+owner+"/"+draft+".mp4",source_bytes:bytes.length,approved_sha256:hash(bytes),
  storage_version:"exact-version",storage_updated_at:"2026-12-20T14:00:00.000Z"};
 const state={receipt:null,allow:true},calls=[],env=environment();
 const options={env,reelId,mode:"upload",
  verifyProviderIdentity:async({authorizedEnvironmentId})=>authorizedEnvironmentId,
  readExact:async binding=>{calls.push("read_exact");return {binding,bytes};},
  createClient:(origin,credential)=>{
   assert.equal(origin,isolatedProjectOrigin);assert.equal(credential,key);
   return {storage:{async getBucket(name){assert.equal(name,store);return {data:{id:store,public:false}};}},
    async rpc(name,args){
     assert.equal(args.p_reel,reelId);assert.equal(args.p_post,undefined);
     if(name==="bind_direct_reel_mux_test_environment"){
      calls.push("bind_environment");
      assert.deepEqual(args,{p_reel:reelId,p_fence:fence,p_project:"FixtureTestEnv"});
      return {data:state.allow&&state.receipt?.state==="claimed"&&state.bind!==false};
     }
     if(name==="verify_direct_reel_mux_test_environment"){
      assert.equal(args.p_project,"FixtureTestEnv");
      return {data:state.allow&&state.bind!==false};
     }
     if(name==="claim_reviewed_direct_reel_work"){
      calls.push("claim");
      if(!state.allow||state.receipt)return {data:null};
      state.receipt={...row};
      return {data:{...state.receipt}};
     }
     if(name==="read_reviewed_direct_reel_work"){calls.push("read");return {data:state.allow&&state.receipt?{...state.receipt}:null};}
     if(name==="advance_reviewed_direct_reel_work"){
      calls.push(args.p_next);assert.equal(args.p_fence,fence);
      if(!state.allow||state.receipt?.state!==args.p_expected)return {data:false};
      state.receipt.state=args.p_next;
      if(args.p_next==="issued")state.receipt.upload_id=args.p_value;
      if(args.p_next==="moderation_creating"){state.receipt.asset_id=args.p_value;state.receipt.playback_id=args.p_extra;}
      if(args.p_next==="moderation_submitted")state.receipt.moderation_id=args.p_value;
      return {data:true};
     }
     assert.fail("Unexpected RPC");
    }};
  },
  providerFactory:({subjectKind})=>{
   assert.equal(subjectKind,"direct_draft");
   return {
    async create(id){calls.push("provider_create");assert.equal(id,reelId);return {uploadId};},
    async transfer(grant,body,mime){calls.push("provider_transfer");assert.equal(grant.uploadId,uploadId);assert.equal(hash(body),row.approved_sha256);assert.equal(mime,"video/mp4");return true;},
    async asset(id,upload,opts){calls.push("provider_asset");assert.equal(id,reelId);assert.equal(upload,uploadId);assert.equal(opts?.requireGeneratedCaptions,false);return {assetId,playbackId};},
    async moderate(id){calls.push("provider_moderate");assert.equal(id,assetId);return modId;},
    async moderation(asset,job,settings){calls.push("provider_review");assert.equal(asset,assetId);assert.equal(job,modId);assert.equal(settings.allowAutomation,false);return "human_review";},
   };
  },
 };
 return {row,state,calls,env,options};
}

test("a real synthetic private MP4 uses typed leases, one provider upload, and moderation without publishing",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"hc-direct-reel-worker-"));
 try{
  const p=join(dir,"source.mp4");
  execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-f","lavfi","-i","color=black:s=64x64:r=24","-t","0.5","-c:v","libx264","-threads","1","-pix_fmt","yuv420p",p],{timeout:12000});
  const bytes=await readFile(p),d=fixture(bytes);
  assert.equal(await runReviewedDirectReel(d.options),"transferred");
  assert.equal(await runReviewedDirectReel(d.options),"held");
  assert.equal(await runReviewedDirectReel({...d.options,mode:"resume"}),"requires_reconciliation");
  assert.equal(await runReviewedDirectReel({...d.options,mode:"moderation"}),"moderation_submitted");
  assert.equal(await runReviewedDirectReel({...d.options,mode:"moderation"}),"human_review");
  assert.equal(d.calls.filter(x=>x==="provider_create").length,1);
  assert.ok(d.calls.indexOf("bind_environment")<d.calls.indexOf("provider_create"));
  const independent=fixture(bytes);
  independent.state.bind=false;
  await assert.rejects(runReviewedDirectReel(independent.options));
  assert.equal(independent.calls.includes("provider_create"),false);
  assert.equal(d.calls.filter(x=>x==="provider_transfer").length,1);
  assert.equal(d.calls.filter(x=>x==="provider_moderate").length,1);
  assert.equal(d.state.receipt.state,"human_review");
  const bad=fixture(bytes);
  bad.options.readExact=async binding=>({binding:{...binding,version:"newer"},bytes});
  await assert.rejects(runReviewedDirectReel(bad.options));
  assert.deepEqual(bad.calls,["claim"]);
  const withdrawn=fixture(bytes);
  withdrawn.options.readExact=async binding=>{withdrawn.state.allow=false;return {binding,bytes};};
  await assert.rejects(runReviewedDirectReel(withdrawn.options));
  assert.equal(withdrawn.calls.includes("provider_create"),false);
 }finally{await rm(dir,{recursive:true,force:true});}
});
test("held, wrong environment and cross-kind leases do not reach the provider",async()=>{
 const d=fixture(Buffer.from("fixture"));
 assert.throws(()=>validateReelLease(d.row,reelId));
 assert.throws(()=>validateDirectReelLease({...d.row,source_kind:"feed_post"},reelId));
 assert.throws(()=>validateDirectReelLease({...d.row,source_reference:"hoopfeed-private-videos/"+owner+"/"+draft+".mp4"},reelId));
 assert.equal(await runReviewedDirectReel({...d.options,env:{}}),"held");
 for(const e of [{NEXT_PUBLIC_SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co"},{HOOPREELS_ISOLATED_AUTO_PUBLISH:"true"},{SUPABASE_SERVICE_ROLE_KEY:"wrong"}]){
  await assert.rejects(runReviewedDirectReel({...d.options,env:{...d.env,...e},createClient:()=>assert.fail("Must not connect")}));
 }
 assert.deepEqual(d.calls,[]);
});
test("Mux receipt reconciliation binds direct upload and asset to the distinct direct namespace",async()=>{
 const env={...environment(),MUX_TOKEN_ID:"fixtureToken",MUX_TOKEN_SECRET:"fixtureSecret",HOOPREELS_MUX_REVIEWED_UPLOAD_HOSTS:"upload.fixture.mux.com"};
 let expected="hc-reel-direct:"+reelId,assetPassthrough=expected,lastBody,assetTest=true,length=.5;
 const fake=async(url,opt)=>{
  if(opt.body)lastBody=JSON.parse(opt.body);
  const data=url.endsWith("/"+assetId)
   ? {id:assetId,passthrough:assetPassthrough,status:"ready",duration:length,test:assetTest,playback_ids:[{id:playbackId,policy:"signed"}]}
   : url.includes("/robots/")
    ? {id:modId,status:"pending",workflow:"moderate",parameters:lastBody.parameters}
    : {id:uploadId,timeout:600,asset_id:assetId,status:opt.method==="POST"?"waiting":"asset_created",
    url:"https://upload.fixture.mux.com/"+uploadId,new_asset_settings:{passthrough:expected,playback_policies:["signed"],test:true}};
  return new Response(JSON.stringify({data}),{headers:{"content-type":"application/json"}});
 };
 const direct=createReviewedReelProvider({env,fetcher:fake,subjectKind:"direct_draft"});
 await direct.create(reelId);
 assert.equal(lastBody.new_asset_settings.passthrough,"hc-reel-direct:"+reelId);
 assert.equal(lastBody.test,true);
 assert.equal(lastBody.new_asset_settings.test,true);
 await assert.rejects(direct.create(draft));
 assert.deepEqual(await direct.asset(reelId,uploadId),{assetId,playbackId});
 assert.equal(await direct.moderate(assetId),modId);
 assert.equal(lastBody.parameters.max_samples,3);
 assert.equal(lastBody.parameters.include_transcript,true);
 assetPassthrough="hc-reel:"+reelId;
 await assert.rejects(direct.moderate(assetId));
 assetPassthrough=expected;
 assetTest=false;
 await assert.rejects(direct.asset(reelId,uploadId));
 assetTest=true;
 length=10.001;
 await assert.rejects(direct.asset(reelId,uploadId));
 length=.5;
 assetPassthrough="hc-reel:"+reelId;
 await assert.rejects(direct.asset(reelId,uploadId));
 expected=assetPassthrough;
 await assert.rejects(direct.asset(reelId,uploadId));
});
test("protected direct worker dispatch requires the exact approved Reel and separate budget opt-in",async()=>{
 const {run}=await import("./run-reviewed-reel-worker.mjs");
 const base=environment();
 delete base.HOOPREELS_DIRECT_MUX_BUDGET_APPROVED;
 delete base.HOOPREELS_ISOLATED_APPROVED_DIRECT_REEL_ID;
 const offlineOnly=()=>assert.fail("An unapproved dispatch must not construct a client");
 assert.equal(await run({env:base,mode:"direct-upload",postId:reelId,createClient:offlineOnly}),"held");
 assert.equal(await run({env:{...base,HOOPREELS_DIRECT_MUX_BUDGET_APPROVED:"true",HOOPREELS_ISOLATED_APPROVED_DIRECT_REEL_ID:draft},mode:"direct-upload",postId:reelId,createClient:offlineOnly}),"held");
 assert.equal(await run({env:{...base,HOOPREELS_DIRECT_MUX_BUDGET_APPROVED:"true",HOOPREELS_ISOLATED_APPROVED_DIRECT_REEL_ID:reelId},mode:"direct-upload",postId:reelId,createClient:offlineOnly}),"held");
});

test("decoded videos over ten seconds cannot reserve a provider call",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"hc-direct-reel-cost-"));
 try{
  const p=join(dir,"source.mp4");
  execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-f","lavfi","-i","color=black:s=64x64:r=24","-t","10.5","-c:v","libx264","-threads","1","-pix_fmt","yuv420p",p],{timeout:12000});
  const d=fixture(await readFile(p));
  await assert.rejects(runReviewedDirectReel(d.options));
  assert.deepEqual(d.calls,["claim","read_exact"]);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test("direct provider allocation refuses even short clips with an audio track",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"hc-direct-reel-silence-"));
 try{
  const p=join(dir,"audio.mp4");
  execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-f","lavfi","-i","color=black:s=64x64:r=24",
   "-f","lavfi","-i","anullsrc=channel_layout=mono:sample_rate=44100","-t","0.5",
   "-c:v","libx264","-threads","1","-pix_fmt","yuv420p","-c:a","aac",p],{timeout:12000});
  const d=fixture(await readFile(p));
  await assert.rejects(runReviewedDirectReel(d.options));
  assert.deepEqual(d.calls,["claim","read_exact"]);
 }finally{await rm(dir,{recursive:true,force:true});}
});

test("isolated cleanup uses only exact provider project, Reel and service-only lease RPCs",async()=>{
 const {runReviewedDirectMuxCleanup}=await import("../lib/hoopreels/direct-reviewed-mux-cleanup.mjs");
 const env={...environment(),HOOPREELS_ISOLATED_DIRECT_CLEANUP_APPROVED:"true",HOOPREELS_DIRECT_MUX_BUDGET_APPROVED:"false"};
 const lease={reel_id:reelId,project_binding:"FixtureTestEnv"}, proof={asset:"absent_confirmed"},calls=[];
 const f={env,reelId,
  createClient:(origin,k)=>{assert.equal(origin,isolatedProjectOrigin);assert.equal(k,key);return {async rpc(name,args){
   calls.push(name);assert.equal(args.p_reel,reelId);assert.equal(args.p_project,"FixtureTestEnv");
   if(name.startsWith("claim"))return {data:lease};
   assert.deepEqual(args.p_lease,lease);
   if(name.startsWith("confirm"))assert.equal(args.p_proof,proof);
   return {data:true};
  }};},
  cleanup:async({db,authorizedEnvironmentId})=>{
   assert.equal(authorizedEnvironmentId,"FixtureTestEnv");
   assert.equal(await db.claim(draft),null);
   assert.deepEqual(await db.claim(reelId),lease);
   assert.equal(await db.verify({...lease,project_binding:"fixturetestenv"}),false);
   assert.equal(await db.verify(lease),true);
   assert.equal(await db.confirm(lease,proof),true);
   return {state:"provider_cleanup_confirmed"};
  },
 };
 assert.equal(await runReviewedDirectMuxCleanup(f),"direct_provider_cleanup_verified");
 assert.deepEqual(calls,["claim_direct_reel_mux_withdrawal","verify_direct_reel_mux_withdrawal","confirm_direct_reel_mux_withdrawal"]);
 assert.equal(await runReviewedDirectMuxCleanup({...f,env:{...env,HOOPREELS_ISOLATED_DIRECT_CLEANUP_APPROVED:"false"},
  createClient:()=>assert.fail("unapproved cleanup may not construct a client")}),"held");
});
