import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {runProductionReviewedReel,productionPilotSubmissionCap} from "../lib/hoopreels/production-reviewed-worker.mjs";
import {verifyProductionMuxIdentity} from "../lib/hoopreels/production-mux-identity.mjs";
import {productionProjectOrigin,productionProjectRef,productionWorkerBindingMatches} from "../lib/server/production-worker-project.mjs";
import {productionMonthlyCapUsd,productionSpendMonth,estimateProductionSubmissionUsd,estimateProductionModerationUsd} from "../lib/hoopreels/production-spend.mjs";
import {isolatedProjectOrigin,isolatedProjectRef} from "../lib/server/isolated-worker-project.mjs";

const postId="86f13236-c527-4590-aced-2b2f6a9d8063",owner="a5b654a0-58a8-4b73-a002-800ff012ba44";
const sourceId="2f7beccd-4498-4ab8-830a-37ad1e4a2ad5",fence="3f7beccd-4498-4ab8-830a-37ad1e4a2ad5";
const uploadId="prodUpload123",assetId="prodAsset123",playbackId="prodPlayback123",modId="prodModeration123";
const bucket="hoopfeed-private-videos";
const hash=b=>createHash("sha256").update(b).digest("hex");
const keyFor=ref=>"e30."+Buffer.from(JSON.stringify({ref,role:"service_role"})).toString("base64url")+".synthetic";
const key=keyFor(productionProjectRef);
function environment(overrides={}){
 return {MUX_TOKEN_ID:"syntheticToken",MUX_TOKEN_SECRET:"syntheticSecret",
  HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID:"FixtureProdEnv",HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME:"HoopCheck Production",
  HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED:"true",HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED:"true",
  HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED:"true",HOOPREELS_DIRECT_MUX_BUDGET_APPROVED:"true",
  NEXT_PUBLIC_SUPABASE_URL:productionProjectOrigin,HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL:productionProjectOrigin,
  SUPABASE_SERVICE_ROLE_KEY:key,...overrides};
}
function fixture(bytes,overrides={}){
 const row={state:"claimed",post_id:postId,owner_id:owner,fence,source_id:sourceId,
  source_reference:bucket+"/"+owner+"/"+sourceId+".mp4",source_bytes:bytes.length,approved_sha256:hash(bytes)};
 const state={receipt:null,claimable:true,cleanupClaimed:false,spend:0,providerReported:null,submissions:0,spendEntries:new Map(),spendReadOverride:null,recordResult:null},calls=[],env=environment(overrides.env);
 const options={env,mode:"upload",postId,
  verifyProviderIdentity:overrides.verifyProviderIdentity??(async({authorizedEnvironmentId})=>authorizedEnvironmentId),
  download:async lease=>{calls.push("download");assert.equal(lease.post_id,postId);return bytes;},
  inspect:overrides.inspect??(async(body,mime)=>{calls.push("inspect");assert.equal(hash(body),row.approved_sha256);assert.equal(mime,"video/mp4");
   return {state:"verified",sha256:row.approved_sha256,duration_ms:5000,width:720,height:1280,audio:true};}),
  createClient:(origin,credential)=>{
   calls.push("client");assert.equal(origin,productionProjectOrigin);assert.equal(credential,key);
   return {storage:{async getBucket(name){calls.push("bucket");assert.equal(name,bucket);return {data:{id:bucket,public:false}};}},
    async rpc(name,args){
     if(name==="claim_reviewed_reel_work"){
      calls.push("claim");assert.equal(args.p_post,postId);
      if(!state.claimable||state.receipt)return {data:null};
      state.receipt={...row};state.claimable=false;return {data:{...state.receipt}};
     }
     if(name==="read_reviewed_reel_work"){calls.push("read");return {data:state.receipt?{...state.receipt}:null};}
     if(name==="advance_reviewed_reel_work"){
      calls.push(args.p_next);assert.equal(args.p_fence,fence);
      if(state.receipt?.state!==args.p_expected)return {data:false};
      state.receipt.state=args.p_next;
      if(args.p_next==="issued")state.receipt.upload_id=args.p_value;
      if(args.p_next==="moderation_creating"){state.receipt.asset_id=args.p_value;state.receipt.playback_id=args.p_extra;}
      if(args.p_next==="moderation_submitted")state.receipt.moderation_id=args.p_value;
      return {data:true};
     }
     if(name==="read_production_mux_spend"){
      calls.push("spend_read");assert.equal(args.p_month,productionSpendMonth());
      if(state.spendReadOverride)return state.spendReadOverride;
      return {data:{month:productionSpendMonth(),estimated_spend_usd:state.spend,provider_reported_usd:state.providerReported,submissions:state.submissions}};
     }
     if(name==="record_production_mux_spend"){
      calls.push("spend_record_"+args.p_kind);
      if(state.recordResult===false)return {data:false};
      const entryKey=args.p_post+":"+args.p_kind;
      if(state.spendEntries.has(entryKey))return {data:state.spendEntries.get(entryKey)===args.p_amount_usd};
      state.spendEntries.set(entryKey,args.p_amount_usd);state.spend+=args.p_amount_usd;
      if(args.p_kind==="submission")state.submissions+=1;
      return {data:true};
     }
     if(name==="claim_reel_provider_cleanup"){
      calls.push("cleanup_claim");
      if(state.cleanupClaimed)return {data:null};
      state.cleanupClaimed=true;
      return {data:{post_id:postId,fence,upload_id:uploadId,asset_id:assetId,reason:"withdrawn"}};
     }
     if(name==="confirm_reel_provider_cleanup"){calls.push("cleanup_confirm");return {data:true};}
     assert.fail("Unexpected RPC "+name);
    }};
  },
  providerFactory:(args)=>{
   calls.push("provider_factory");assert.deepEqual(Object.keys(args),["env"]);
   return {
    async create(id){calls.push("provider_create");assert.equal(id,postId);return {uploadId};}
    ,async transfer(grant,body,mime){calls.push("provider_transfer");assert.equal(grant.uploadId,uploadId);assert.equal(hash(body),row.approved_sha256);assert.equal(mime,"video/mp4");
     if(overrides.transferThrows)throw Error("ambiguous provider outcome");return true;}
    ,async asset(id,upload,opts){calls.push("provider_asset");assert.equal(id,postId);assert.equal(upload,uploadId);assert.equal(opts?.requireGeneratedCaptions,false);return {assetId,playbackId};}
    ,async moderate(id){calls.push("provider_moderate");assert.equal(id,assetId);return modId;}
    ,async moderation(asset,job,settings){calls.push("provider_review");assert.equal(asset,assetId);assert.equal(job,modId);assert.equal(settings.allowAutomation,false);return "human_review";}
   };
  },
  cleanupProviderFactory:()=>({async remove(){calls.push("cleanup_remove");return true;}}),
 };
 return {row,state,calls,env,options};
}
const bytes=Buffer.from("synthetic production reel bytes");

test("production upload, moderation and human review run once per durable step",async()=>{
 const d=fixture(bytes);
 assert.equal(await runProductionReviewedReel(d.options),"transferred");
 assert.equal(await runProductionReviewedReel(d.options),"held");
 assert.equal(await runProductionReviewedReel({...d.options,mode:"resume"}),"requires_reconciliation");
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"moderation_submitted");
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"human_review");
 assert.equal(d.calls.filter(x=>x==="provider_create").length,1);
 assert.equal(d.calls.filter(x=>x==="provider_transfer").length,1);
 assert.equal(d.calls.filter(x=>x==="provider_moderate").length,1);
});

test("any processing gate off holds the production worker before any client, identity or provider call",async()=>{
 for(const gate of ["HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED","HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED","HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED","HOOPREELS_DIRECT_MUX_BUDGET_APPROVED"]){
  for(const value of ["false",undefined]){
   const d=fixture(bytes,{env:{[gate]:value}});
   assert.equal(await runProductionReviewedReel(d.options),"held");
   assert.equal(d.calls.length,0);
  }
 }
});

test("production worker refuses the isolated project, a mismatched binding and the test environment identity",async()=>{
 const isolated=fixture(bytes,{env:{NEXT_PUBLIC_SUPABASE_URL:isolatedProjectOrigin,HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL:isolatedProjectOrigin,SUPABASE_SERVICE_ROLE_KEY:keyFor(isolatedProjectRef)}});
 await assert.rejects(runProductionReviewedReel(isolated.options));
 const wrongKey=fixture(bytes,{env:{SUPABASE_SERVICE_ROLE_KEY:keyFor(isolatedProjectRef)}});
 await assert.rejects(runProductionReviewedReel(wrongKey.options));
 const wrongUrl=fixture(bytes,{env:{HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL:isolatedProjectOrigin}});
 await assert.rejects(runProductionReviewedReel(wrongUrl.options));
 const testName=fixture(bytes,{env:{HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME:"HoopCheck Test"}});
 assert.equal(await runProductionReviewedReel(testName.options),"held");
 assert.equal(testName.calls.length,0);
 const autoPublish=fixture(bytes,{env:{HOOPREELS_ISOLATED_AUTO_PUBLISH:"true"}});
 await assert.rejects(runProductionReviewedReel(autoPublish.options));
 const mismatchedIdentity=fixture(bytes,{verifyProviderIdentity:async()=>"SomeOtherEnvironment"});
 await assert.rejects(runProductionReviewedReel(mismatchedIdentity.options));
 assert.equal(mismatchedIdentity.calls.filter(x=>x==="provider_factory").length,0);
 assert.equal(mismatchedIdentity.calls.filter(x=>x==="provider_create").length,0);
});

test("pilot fence and media caps hold in code: exhausted fence, over-long and over-resolution media never reach the provider",async()=>{
 assert.equal(productionPilotSubmissionCap,10);
 const fenced=fixture(bytes);
 fenced.state.claimable=false;
 assert.equal(await runProductionReviewedReel(fenced.options),"held");
 assert.equal(fenced.calls.filter(x=>x==="provider_create").length,0);
 const tooLong=fixture(bytes,{inspect:async body=>({state:"verified",sha256:hash(body),duration_ms:61000,width:720,height:1280,audio:true})});
 await assert.rejects(runProductionReviewedReel(tooLong.options));
 assert.equal(tooLong.calls.filter(x=>x==="provider_create").length,0);
 const tooLarge=fixture(bytes,{inspect:async body=>({state:"verified",sha256:hash(body),duration_ms:5000,width:2160,height:3840,audio:true})});
 await assert.rejects(runProductionReviewedReel(tooLarge.options));
 assert.equal(tooLarge.calls.filter(x=>x==="provider_create").length,0);
 const wrongDigest=fixture(bytes,{inspect:async()=>({state:"verified",sha256:hash(Buffer.from("other")),duration_ms:5000,width:720,height:1280,audio:true})});
 await assert.rejects(runProductionReviewedReel(wrongDigest.options));
 assert.equal(wrongDigest.calls.filter(x=>x==="provider_create").length,0);
});

test("an ambiguous transfer outcome is held for reconciliation and never replayed",async()=>{
 const d=fixture(bytes,{transferThrows:true});
 await assert.rejects(runProductionReviewedReel(d.options));
 assert.equal(d.state.receipt.state,"transferring");
 assert.equal(await runProductionReviewedReel(d.options),"held");
 assert.equal(await runProductionReviewedReel({...d.options,mode:"resume"}),"requires_reconciliation");
 assert.equal(d.calls.filter(x=>x==="provider_create").length,1);
 assert.equal(d.calls.filter(x=>x==="provider_transfer").length,1);
});

test("a mid-run gate change aborts before any provider call",async()=>{
 const d=fixture(bytes);
 const inner=d.options.createClient;
 d.options.createClient=(origin,credential)=>{
  const client=inner(origin,credential);
  const rpc=client.rpc.bind(client);
  client.rpc=async(name,args)=>{const result=await rpc(name,args);
   if(name==="claim_reviewed_reel_work")d.env.HOOPREELS_DURABLE_PUBLICATION_ENABLED="true";
   return result;};
  return client;
 };
 await assert.rejects(runProductionReviewedReel(d.options));
 assert.equal(d.calls.filter(x=>x==="provider_create").length,0);
});

test("cleanup mode needs its own gate and confirms provider removal without claiming privacy erasure",async()=>{
 const ungated=fixture(bytes);
 assert.equal(await runProductionReviewedReel({...ungated.options,mode:"cleanup"}),"held");
 assert.equal(ungated.calls.length,0);
 const d=fixture(bytes,{env:{HOOPREELS_PROVIDER_CLEANUP_ENABLED:"true",HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED:undefined,HOOPREELS_DIRECT_MUX_BUDGET_APPROVED:undefined}});
 assert.equal(await runProductionReviewedReel({...d.options,mode:"cleanup"}),"confirmed");
 assert.deepEqual(d.calls.filter(x=>x.startsWith("cleanup")),["cleanup_claim","cleanup_remove","cleanup_confirm"]);
 assert.equal(d.calls.filter(x=>x==="spend_read").length,0);
 assert.equal(await runProductionReviewedReel({...d.options,mode:"cleanup"}),"held");
});

test("spend cap reached holds new processing before any claim or provider call",async()=>{
 const d=fixture(bytes);
 d.state.spend=100;
 assert.equal(await runProductionReviewedReel(d.options),"held");
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"held");
 assert.equal(d.calls.filter(x=>x==="claim").length,0);
 assert.equal(d.calls.filter(x=>x==="provider_create").length,0);
 const nearCap=fixture(bytes);
 nearCap.state.spend=99.90;
 assert.equal(await runProductionReviewedReel(nearCap.options),"held");
 assert.equal(nearCap.calls.filter(x=>x==="provider_create").length,0);
});

test("configured cap below the next submission estimate holds pre-claim; invalid or over-ceiling caps hold everything",async()=>{
 const low=fixture(bytes,{env:{HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"0.10"}});
 assert.equal(await runProductionReviewedReel(low.options),"held");
 assert.equal(low.calls.filter(x=>x==="claim").length,0);
 assert.equal(low.calls.filter(x=>x==="provider_create").length,0);
 for(const cap of ["0","250","100.01","abc","-5"]){
  const d=fixture(bytes,{env:{HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:cap}});
  assert.equal(await runProductionReviewedReel(d.options),"held");
  assert.equal(d.calls.length,0);
 }
 const exact=fixture(bytes,{env:{HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"50"}});
 assert.equal(await runProductionReviewedReel(exact.options),"transferred");
});

test("ambiguous spend readback holds processing and never assumes headroom",async()=>{
 const month=productionSpendMonth();
 const variants=[
  {error:{message:"unavailable"}},
  {data:null},
  {data:{month:"1999-01",estimated_spend_usd:0,provider_reported_usd:null,submissions:0}},
  {data:{month,estimated_spend_usd:"lots",provider_reported_usd:null,submissions:0}},
  {data:{month,estimated_spend_usd:5,provider_reported_usd:"unknown",submissions:1}},
  {data:{month,estimated_spend_usd:5,provider_reported_usd:150,submissions:1}},
  {data:{month,estimated_spend_usd:5,provider_reported_usd:null,submissions:"many"}},
 ];
 for(const override of variants){
  const d=fixture(bytes);
  d.state.spendReadOverride=override;
  assert.equal(await runProductionReviewedReel(d.options),"held");
  assert.equal(d.calls.filter(x=>x==="provider_create").length,0);
  assert.equal(d.calls.filter(x=>x==="claim").length,0);
 }
});

test("completed work records durable spend exactly once per post and kind",async()=>{
 const d=fixture(bytes);
 assert.equal(await runProductionReviewedReel(d.options),"transferred");
 assert.equal(d.state.spend,estimateProductionSubmissionUsd());
 assert.equal(d.state.submissions,1);
 assert.equal(await runProductionReviewedReel(d.options),"held");
 assert.equal(d.state.spend,estimateProductionSubmissionUsd());
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"moderation_submitted");
 assert.equal(d.state.spend,estimateProductionSubmissionUsd()+estimateProductionModerationUsd());
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"human_review");
 assert.equal(d.calls.filter(x=>x==="spend_record_submission").length,1);
 assert.equal(d.calls.filter(x=>x==="spend_record_moderation").length,1);
});

test("a failed spend record after a completed transfer is a reconciliation hold, never a silent pass or replay",async()=>{
 const d=fixture(bytes);
 d.state.recordResult=false;
 await assert.rejects(runProductionReviewedReel(d.options));
 assert.equal(d.calls.filter(x=>x==="provider_transfer").length,1);
 d.state.recordResult=null;
 assert.equal(await runProductionReviewedReel(d.options),"held");
 assert.equal(d.calls.filter(x=>x==="provider_transfer").length,1);
 assert.equal(d.calls.filter(x=>x==="provider_create").length,1);
});

test("spend configuration surface: approved default, ceiling and conservative estimates",()=>{
 assert.equal(productionMonthlyCapUsd({}),100);
 assert.equal(productionMonthlyCapUsd({HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"50"}),50);
 assert.equal(productionMonthlyCapUsd({HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"100"}),100);
 assert.equal(productionMonthlyCapUsd({HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"100.01"}),null);
 assert.equal(productionMonthlyCapUsd({HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"0"}),null);
 assert.equal(productionMonthlyCapUsd({HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"-5"}),null);
 assert.equal(productionSpendMonth(new Date("2026-12-22T00:00:00Z")),"2026-12");
 assert.equal(estimateProductionSubmissionUsd(),0.15);
 assert.equal(estimateProductionSubmissionUsd(30000),0.08);
 assert.equal(estimateProductionSubmissionUsd(61000),null);
 assert.equal(estimateProductionModerationUsd(),0.25);
});

test("production binding matches only the production project and its own service-role key",()=>{
 assert.equal(productionWorkerBindingMatches(productionProjectOrigin,productionProjectRef,key),true);
 assert.equal(productionWorkerBindingMatches(isolatedProjectOrigin,isolatedProjectRef,keyFor(isolatedProjectRef)),false);
 assert.equal(productionWorkerBindingMatches(productionProjectOrigin,productionProjectRef,keyFor(isolatedProjectRef)),false);
 assert.equal(productionWorkerBindingMatches(productionProjectOrigin,isolatedProjectRef,key),false);
});

test("production Mux identity accepts only the approved production environment",async()=>{
 const data={organization_name:"HoopCheck",environment_id:"FixtureProdEnv",environment_name:"HoopCheck Production",environment_type:"production",permissions:["video:read","video:write"]};
 const run=(overrides={},response={})=>verifyProductionMuxIdentity({
  authorizedEnvironmentId:"FixtureProdEnv",authorizedEnvironmentName:"HoopCheck Production",
  authorization:"Basic "+Buffer.from("syntheticToken:syntheticSecret").toString("base64"),
  request:async(url,init)=>{assert.equal(url,"https://api.mux.com/system/v1/whoami");assert.equal(init.redirect,"error");
   return {ok:true,redirected:false,url,...response};},
  parse:async()=>({data:{...data,...overrides}})});
 assert.equal(await run(),"FixtureProdEnv");
 for(const overrides of [{environment_type:"development"},{environment_name:"HoopCheck Test"},{environment_id:"different"},{organization_name:"Other"},{permissions:["video:read"]}])
  await assert.rejects(run(overrides));
 await assert.rejects(run({},{redirected:true}));
 await assert.rejects(verifyProductionMuxIdentity({authorizedEnvironmentId:"FixtureProdEnv",authorizedEnvironmentName:"HoopCheck Test",authorization:"Basic e30=",request:async()=>{throw Error("must not be called");}}));
});
