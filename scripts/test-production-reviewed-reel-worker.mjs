import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {runProductionReviewedReel,productionPilotSubmissionCap} from "../lib/hoopreels/production-reviewed-worker.mjs";
import {verifyProductionMuxIdentity} from "../lib/hoopreels/production-mux-identity.mjs";
import {productionProjectOrigin,productionProjectRef,productionWorkerBindingMatches} from "../lib/server/production-worker-project.mjs";
import {productionMonthlyCapUsd,productionSpendMonth,estimateProductionSubmissionUsd,estimateProductionModerationUsd,estimateProductionDeliveryUsd,estimateProductionStorageUsd,productionRobotsSamples,productionMuxRateTable,validateProductionSpendReadback,validateProductionSpendReservation,productionSpendAllows} from "../lib/hoopreels/production-spend.mjs";
import {scan,pilotFailureCode} from "./scan-production-reel-pilot.mjs";
import {run as runGenericReelWorker} from "./run-reviewed-reel-worker.mjs";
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
  HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"100",
  NEXT_PUBLIC_SUPABASE_URL:productionProjectOrigin,HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL:productionProjectOrigin,
  SUPABASE_SERVICE_ROLE_KEY:key,...overrides};
}
function fixture(bytes,overrides={}){
 const pid=overrides.postId??postId;
 const row={state:"claimed",post_id:pid,owner_id:owner,fence,source_id:sourceId,
  source_reference:bucket+"/"+owner+"/"+sourceId+".mp4",source_bytes:bytes.length,approved_sha256:hash(bytes)};
 const state={receipt:null,claimable:true,cleanupClaimed:false,spend:0,providerReported:null,submissions:0,lifetime:null,spendEntries:new Map(),spendReadOverride:null,recordResult:null,reserveResult:undefined,reserved:0,autoPublish:null,autoPublishCaptionLabel:null,lastAllowAutomation:null,lastRequireCaptions:null,machineApproved:false},calls=[],env=environment(overrides.env);
 const options={env,mode:"upload",postId:pid,
  verifyProviderIdentity:overrides.verifyProviderIdentity??(async({authorizedEnvironmentId})=>authorizedEnvironmentId),
  download:async lease=>{calls.push("download");assert.equal(lease.post_id,pid);return bytes;},
  inspect:overrides.inspect??(async(body,mime)=>{calls.push("inspect");assert.equal(hash(body),row.approved_sha256);assert.equal(mime,"video/mp4");
   return {state:"verified",sha256:row.approved_sha256,duration_ms:5000,width:720,height:1280,audio:true};}),
  createClient:(origin,credential)=>{
   calls.push("client");assert.equal(origin,productionProjectOrigin);assert.equal(credential,key);
   return {storage:{async getBucket(name){calls.push("bucket");assert.equal(name,bucket);return {data:{id:bucket,public:false}};}},
    async rpc(name,args){
     if(name==="claim_reviewed_reel_work"){
      calls.push("claim");assert.equal(args.p_post,pid);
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
      const lifetimeCount=[...state.spendEntries.entries()].filter(([k,v])=>k.endsWith(":submission")&&v.state!=="released").length;
      return {data:{month:productionSpendMonth(),estimated_spend_usd:state.spend,provider_reported_usd:state.providerReported,submissions:state.submissions,reserved_usd:state.reserved,lifetime_submissions:state.lifetime??Math.max(state.submissions,lifetimeCount)}};
     }
     if(name==="reserve_production_mux_spend"){
      calls.push("spend_reserve_"+args.p_kind);
      if(state.reserveResult!==undefined)return {data:{result:state.reserveResult}};
      const entryKey=args.p_post+":"+args.p_kind,existing=state.spendEntries.get(entryKey);
      if(existing?.state==="recorded")return {data:{result:"already_recorded"}};
      if(existing?.state==="reserved")return {data:{result:"refused"}};
      const accrued=Math.max(state.spend,state.providerReported??0)+state.reserved;
      if(accrued+args.p_amount_usd>=args.p_cap_usd)return {data:{result:"refused"}};
      state.spendEntries.set(entryKey,{amount:args.p_amount_usd,state:"reserved"});
      state.reserved+=args.p_amount_usd;
      return {data:{result:"reserved"}};
     }
     if(name==="release_production_mux_spend"){
      calls.push("spend_release_"+args.p_kind);
      const entryKey=args.p_post+":"+args.p_kind,existing=state.spendEntries.get(entryKey);
      if(existing?.state==="reserved"){existing.state="released";state.reserved-=existing.amount;}
      return {data:true};
     }
     if(name==="record_production_mux_spend"){
      calls.push("spend_record_"+args.p_kind);
      if(state.recordResult===false)return {data:false};
      const entryKey=args.p_post+":"+args.p_kind,existing=state.spendEntries.get(entryKey);
      if(existing?.state==="recorded")return {data:existing.amount===args.p_amount_usd};
      if(existing?.state==="reserved"){
       if(existing.amount!==args.p_amount_usd)return {data:false};
       existing.state="recorded";state.reserved-=existing.amount;
      }else{
       state.spendEntries.set(entryKey,{amount:args.p_amount_usd,state:"recorded"});
      }
      state.spend+=args.p_amount_usd;
      if(args.p_kind==="submission")state.submissions+=1;
      return {data:true};
     }
     if(name==="finalize_clean_reel_scan"){
      calls.push("finalize_clean_scan");
      assert.equal(args.p_post,pid);assert.equal(args.p_fence,fence);
      if(state.receipt?.state!=="moderation_submitted")return {data:false};
      state.receipt.state="human_review";state.machineApproved=true;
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
   calls.push("provider_factory");assert.deepEqual(Object.keys(args).sort(),["autoPublish","autoPublishCaptionLabel","env"]);
   state.autoPublish=args.autoPublish;state.autoPublishCaptionLabel=args.autoPublishCaptionLabel;
   return {
    async create(id){calls.push("provider_create");assert.equal(id,pid);return {uploadId};}
    ,async transfer(grant,body,mime){calls.push("provider_transfer");assert.equal(grant.uploadId,uploadId);assert.equal(hash(body),row.approved_sha256);assert.equal(mime,"video/mp4");
     if(overrides.transferThrows)throw Error("ambiguous provider outcome");return true;}
    ,async asset(id,upload,opts){calls.push("provider_asset");assert.equal(id,pid);assert.equal(upload,uploadId);state.lastRequireCaptions=opts?.requireGeneratedCaptions;return {assetId,playbackId};}
    ,async moderate(id){calls.push("provider_moderate");assert.equal(id,assetId);return modId;}
    ,async moderation(asset,job,settings){calls.push("provider_review");assert.equal(asset,assetId);assert.equal(job,modId);state.lastAllowAutomation=settings.allowAutomation;return overrides.moderationResult??(settings.allowAutomation?"machine_clean":"human_review");}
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
 const cleaned=await runProductionReviewedReel({...d.options,mode:"cleanup"});
 // privacy_complete is a field on the cleanup result object, not a
 // comment: Mux asset deletion is not Robots erasure, so it stays false.
 assert.equal(typeof cleaned,"object");
 assert.equal(cleaned.state,"confirmed");
 assert.equal(Object.hasOwn(cleaned,"privacy_complete"),true);
 assert.equal(cleaned.privacy_complete,false);
 assert.deepEqual(cleaned,{state:"confirmed",privacy_complete:false});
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
 nearCap.state.spend=99.99;
 assert.equal(await runProductionReviewedReel(nearCap.options),"held");
 assert.equal(nearCap.calls.filter(x=>x==="provider_create").length,0);
});

test("hard cap boundary: exactly at cap and one cent over refuse every billable operation, with no provider call",async()=>{
 // Exactly at the cap: accrued == cap refuses upload and moderation.
 const atCap=fixture(bytes);
 atCap.state.spend=100;
 assert.equal(await runProductionReviewedReel(atCap.options),"held");
 assert.equal(await runProductionReviewedReel({...atCap.options,mode:"moderation"}),"held");
 assert.equal(atCap.calls.filter(x=>x.startsWith("provider_")).length,0);
 assert.equal(atCap.calls.filter(x=>x==="claim").length,0);
 // One cent over the cap on the accrued total also refuses.
 const overCap=fixture(bytes);
 overCap.state.spend=100.01;
 assert.equal(await runProductionReviewedReel(overCap.options),"held");
 assert.equal(overCap.calls.filter(x=>x.startsWith("provider_")).length,0);
 // One cent under the cap: the next operation's estimate reaches the cap,
 // so it is refused before the provider is touched.
 const oneCentUnder=fixture(bytes);
 oneCentUnder.state.spend=99.99;
 assert.equal(await runProductionReviewedReel({...oneCentUnder.options,mode:"moderation"}),"held");
 assert.equal(oneCentUnder.calls.filter(x=>x==="provider_moderate").length,0);
 // The shared pre-call decision itself: reaching or exceeding refuses.
 assert.equal(productionSpendAllows({effectiveUsd:100,estimateUsd:0.01,capUsd:100}),false);
 assert.equal(productionSpendAllows({effectiveUsd:99.99,estimateUsd:0.01,capUsd:100}),false);
 assert.equal(productionSpendAllows({effectiveUsd:99.98,estimateUsd:0.01,capUsd:100}),true);
 assert.equal(productionSpendAllows({effectiveUsd:0,estimateUsd:0.01,capUsd:100}),true);
 assert.equal(productionSpendAllows({effectiveUsd:null,estimateUsd:0.01,capUsd:100}),false);
});

test("moderation pre-call check refuses before any provider call when the job estimate would reach the cap",async()=>{
 const d=fixture(bytes);
 assert.equal(await runProductionReviewedReel(d.options),"transferred");
 d.state.spend=99.99;
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"held");
 assert.equal(d.calls.filter(x=>x==="provider_moderate").length,0);
 assert.equal(d.calls.filter(x=>x==="spend_record_moderation").length,0);
});

test("moderation reservation includes the full actual sample cap; the old one-cent estimate cannot authorize a job",async()=>{
 const d=fixture(bytes,{env:{HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"0.03"}});
 assert.equal(await runProductionReviewedReel(d.options),"transferred");
 assert.equal(d.state.spend,0.01);
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"held");
 assert.equal(d.calls.filter(x=>x==="provider_moderate").length,0);
 assert.equal(d.calls.filter(x=>x==="spend_reserve_moderation").length,0);
});

test("configured cap below the next submission estimate holds pre-claim; invalid or over-ceiling caps hold everything",async()=>{
 const low=fixture(bytes,{env:{HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"0.10"}});
 low.state.spend=0.09;
 assert.equal(await runProductionReviewedReel(low.options),"held");
 assert.equal(low.calls.filter(x=>x==="claim").length,0);
 assert.equal(low.calls.filter(x=>x==="provider_create").length,0);
 for(const cap of [undefined,"","0","250","100.01","abc","-5"]){
  for(const mode of ["upload","resume","moderation"]){
   const d=fixture(bytes,{env:{HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:cap}});
   assert.equal(await runProductionReviewedReel({...d.options,mode}),"held");
   assert.equal(d.calls.length,0);
  }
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

test("spend configuration requires a positive explicit cap; zero/unset never implies paid budget",()=>{
 assert.equal(productionMonthlyCapUsd({}),null);
 assert.equal(productionMonthlyCapUsd({HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:""}),null);
 assert.equal(productionMonthlyCapUsd({HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"50"}),50);
 assert.equal(productionMonthlyCapUsd({HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"100"}),100);
 assert.equal(productionMonthlyCapUsd({HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"100.01"}),null);
 assert.equal(productionMonthlyCapUsd({HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"0"}),null);
 assert.equal(productionMonthlyCapUsd({HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"-5"}),null);
 assert.equal(productionSpendMonth(new Date("2026-12-22T00:00:00Z")),"2026-12");
 assert.equal(estimateProductionSubmissionUsd(),0.01);
 assert.equal(estimateProductionSubmissionUsd(30000),0.01);
 assert.equal(estimateProductionSubmissionUsd(61000),null);
 assert.equal(estimateProductionModerationUsd(),0.02);
});

test("rate table matches Mux published pay-as-you-go rates and accrual math is conservative",()=>{
 // Versioned table, sourced from Mux's published pricing page.
 assert.equal(productionMuxRateTable.source,"https://www.mux.com/pricing");
 assert.equal(productionMuxRateTable.encodingBasicPerMinuteUsd,0);
 assert.deepEqual(productionMuxRateTable.storagePerMinutePerMonthRangeUsd,[0.0024,0.003]);
 assert.equal(productionMuxRateTable.storagePerMinutePerMonthUsd,0.003);
 assert.deepEqual(productionMuxRateTable.deliveryPerMinuteRangeUsd,[0.0008,0.001]);
 assert.equal(productionMuxRateTable.deliveryPerMinuteUsd,0.001);
 assert.equal(productionMuxRateTable.deliveryFreeMinutesPerMonth,100000);
 assert.equal(productionMuxRateTable.robotsModerationPerSampleUsd,0.001);
 assert.equal(productionMuxRateTable.robotsSamplingIntervalSeconds,5);
 assert.equal(productionMuxRateTable.robotsMaxSamples,13);
 // Bound the actual request, including a possible endpoint sample.
 assert.equal(productionRobotsSamples(60000),13);
 assert.equal(productionRobotsSamples(10000),3);
 assert.equal(productionRobotsSamples(5000),2);
 assert.equal(productionRobotsSamples(61000),null);
 // Accrual math: estimates round up to the cent, so the ledger never
 // understates; delivery is priced only on read-back / usage sync.
 assert.equal(estimateProductionSubmissionUsd(60000),0.01);
 assert.equal(estimateProductionModerationUsd(60000),0.02);
 assert.equal(estimateProductionDeliveryUsd(1000),1);
 assert.equal(estimateProductionDeliveryUsd(500),0.5);
 assert.equal(estimateProductionDeliveryUsd(-1),null);
});

test("month rollover: the UTC calendar month window turns and a prior-month readback is stale",()=>{
 assert.equal(productionSpendMonth(new Date("2026-12-31T23:59:59Z")),"2026-12");
 assert.equal(productionSpendMonth(new Date("2027-01-01T00:00:00Z")),"2027-01");
 const december={month:"2026-12",estimated_spend_usd:99,provider_reported_usd:null,submissions:9,reserved_usd:0,lifetime_submissions:9};
 assert.deepEqual(validateProductionSpendReadback(december,"2026-12"),{effectiveUsd:99,lifetimeSubmissions:9,reservedUsd:0});
 // The same ledger read in January is a stale-month readback: ambiguous,
 // so it validates to null and the worker holds rather than reusing
 // December's headroom or December's fence count.
 assert.equal(validateProductionSpendReadback(december,"2027-01"),null);
 const january={month:"2027-01",estimated_spend_usd:0,provider_reported_usd:null,submissions:0,reserved_usd:0,lifetime_submissions:9};
 assert.deepEqual(validateProductionSpendReadback(january,"2027-01"),{effectiveUsd:0,lifetimeSubmissions:9,reservedUsd:0});
 // Reservations are month-scoped: an outstanding December reservation
 // counts in December's effective total, while January starts from its
 // own totals (the lifetime fence count is the only figure that carries).
 const decemberReserved={month:"2026-12",estimated_spend_usd:0,provider_reported_usd:null,submissions:0,reserved_usd:0.01,lifetime_submissions:1};
 assert.deepEqual(validateProductionSpendReadback(decemberReserved,"2026-12"),{effectiveUsd:0.01,lifetimeSubmissions:1,reservedUsd:0.01});
 // A readback that cannot report outstanding reservations is ambiguous:
 // headroom cannot be proven, so validation fails closed.
 const noReservedField={month:"2027-01",estimated_spend_usd:0,provider_reported_usd:null,submissions:0,lifetime_submissions:9};
 assert.equal(validateProductionSpendReadback(noReservedField,"2027-01"),null);
});

test("pilot fence is enforced in the worker claim path at ten lifetime submissions and fails closed",async()=>{
 assert.equal(productionPilotSubmissionCap,10);
 const fenced=fixture(bytes);
 fenced.state.lifetime=10;
 fenced.state.submissions=0;
 assert.equal(await runProductionReviewedReel(fenced.options),"held");
 assert.equal(fenced.calls.filter(x=>x==="claim").length,0);
 assert.equal(fenced.calls.filter(x=>x==="provider_create").length,0);
 const over=fixture(bytes);
 over.state.lifetime=11;
 assert.equal(await runProductionReviewedReel(over.options),"held");
 assert.equal(over.calls.filter(x=>x==="claim").length,0);
 // A lifetime count that cannot be read fails closed: no claim, no
 // provider call, even when monthly spend and submissions look empty.
 const unreadable=fixture(bytes);
 unreadable.state.spendReadOverride={data:{month:productionSpendMonth(),estimated_spend_usd:0,provider_reported_usd:null,submissions:0}};
 assert.equal(await runProductionReviewedReel(unreadable.options),"held");
 assert.equal(unreadable.calls.filter(x=>x==="claim").length,0);
 assert.equal(unreadable.calls.filter(x=>x==="provider_create").length,0);
 const inconsistent=fixture(bytes);
 inconsistent.state.spendReadOverride={data:{month:productionSpendMonth(),estimated_spend_usd:0,provider_reported_usd:null,submissions:3,lifetime_submissions:2}};
 assert.equal(await runProductionReviewedReel(inconsistent.options),"held");
 assert.equal(inconsistent.calls.filter(x=>x==="claim").length,0);
 // Nine lifetime submissions is still inside the fence.
 const nine=fixture(bytes);
 nine.state.lifetime=9;
 nine.state.submissions=9;
 assert.equal(await runProductionReviewedReel(nine.options),"transferred");
});

test("an ambiguous outcome does not double-accrue: replays and retries record each charge once",async()=>{
 const d=fixture(bytes);
 assert.equal(await runProductionReviewedReel(d.options),"transferred");
 const afterUpload=d.state.spend;
 assert.equal(await runProductionReviewedReel(d.options),"held");
 assert.equal(await runProductionReviewedReel({...d.options,mode:"resume"}),"requires_reconciliation");
 assert.equal(d.state.spend,afterUpload);
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"moderation_submitted");
 const afterModeration=d.state.spend;
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"human_review");
 assert.equal(d.state.spend,afterModeration);
 assert.equal(d.calls.filter(x=>x==="spend_record_submission").length,1);
 assert.equal(d.calls.filter(x=>x==="spend_record_moderation").length,1);
 assert.equal(d.state.spend,estimateProductionSubmissionUsd()+estimateProductionModerationUsd());
});

test("scan-production-reel-pilot refuses production processing outright and never calls the generic runner",async()=>{
 const env={GITHUB_REF:"refs/heads/main",MODE:"upload",POST_ID:postId,
  HOOPREELS_PILOT_PROCESSING_APPROVED:"true",
  HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_ID:"82rt25",HOOPREELS_PRODUCTION_MUX_ENVIRONMENT_NAME:"Production"};
 let workerCalls=0;
 const worker=async()=>{workerCalls+=1;return "transferred";};
 await assert.rejects(scan(env,async()=>"preflight_ok",worker),
  error=>pilotFailureCode(error)==="PILOT_PROCESSING_REDIRECTED_TO_PRODUCTION_WORKER");
 assert.equal(workerCalls,0);
 const moderationEnv={...env,MODE:"moderation"};
 await assert.rejects(scan(moderationEnv,async()=>"preflight_ok",worker),
  error=>pilotFailureCode(error)==="PILOT_PROCESSING_REDIRECTED_TO_PRODUCTION_WORKER");
 assert.equal(workerCalls,0);
 // The read-only preflight mode still works.
 assert.equal(await scan({...env,MODE:"check"},async()=>"preflight_ok",worker),"preflight_ok");
 assert.equal(workerCalls,0);
});

test("production binding matches only the production project and its own service-role key",()=>{
 assert.equal(productionWorkerBindingMatches(productionProjectOrigin,productionProjectRef,key),true);
 assert.equal(productionWorkerBindingMatches(isolatedProjectOrigin,isolatedProjectRef,keyFor(isolatedProjectRef)),false);
 assert.equal(productionWorkerBindingMatches(productionProjectOrigin,productionProjectRef,keyFor(isolatedProjectRef)),false);
 assert.equal(productionWorkerBindingMatches(productionProjectOrigin,isolatedProjectRef,key),false);
});

test("production Mux identity accepts only the approved production environment",async()=>{
 const data={organization_name:"HoopCheck",environment_id:"FixtureProdEnv",environment_name:"HoopCheck Production",environment_type:"production",permissions:["video:read","video:write","robots:read","robots:write"]};
 const run=(overrides={},response={},requireRobots=true)=>verifyProductionMuxIdentity({
  requireRobots,
  authorizedEnvironmentId:"FixtureProdEnv",authorizedEnvironmentName:"HoopCheck Production",
  authorization:"Basic "+Buffer.from("syntheticToken:syntheticSecret").toString("base64"),
  request:async(url,init)=>{assert.equal(url,"https://api.mux.com/system/v1/whoami");assert.equal(init.redirect,"error");
   return {ok:true,redirected:false,url,...response};},
  parse:async()=>({data:{...data,...overrides}})});
 assert.equal(await run(),"FixtureProdEnv");
 assert.equal(await run({permissions:["video:read","video:write"]},{},false),"FixtureProdEnv");
 for(const overrides of [{environment_type:"development"},{environment_name:"HoopCheck Test"},{environment_id:"different"},{organization_name:"Other"},{permissions:["video:read"]},{permissions:["video:read","video:write"]},{permissions:["video:read","video:write","robots:read"]}])
  await assert.rejects(run(overrides));
 await assert.rejects(run({},{redirected:true}));
 await assert.rejects(verifyProductionMuxIdentity({authorizedEnvironmentId:"FixtureProdEnv",authorizedEnvironmentName:"HoopCheck Test",authorization:"Basic e30=",request:async()=>{throw Error("must not be called");}}));
});

test("cap arithmetic is cent-exact and reservation results validate strictly",()=>{
 // 0.09 + 0.01 is 0.09999999999999999 in binary floating point; the cap
 // decision must still refuse an operation that exactly reaches the cap.
 assert.equal(productionSpendAllows({effectiveUsd:0.09,estimateUsd:0.01,capUsd:0.10}),false);
 assert.equal(productionSpendAllows({effectiveUsd:0.29,estimateUsd:0.01,capUsd:0.30}),false);
 assert.equal(productionSpendAllows({effectiveUsd:0.28,estimateUsd:0.01,capUsd:0.30}),true);
 // Sub-cent precision is refused outright, never rounded into headroom.
 assert.equal(productionSpendAllows({effectiveUsd:0,estimateUsd:0.005,capUsd:100}),false);
 assert.equal(productionSpendAllows({effectiveUsd:0.001,estimateUsd:0.01,capUsd:100}),false);
 // The reservation RPC's three outcomes validate; anything else is
 // ambiguous and the worker holds.
 assert.equal(validateProductionSpendReservation({result:"reserved"}),"reserved");
 assert.equal(validateProductionSpendReservation({result:"already_recorded"}),"already_recorded");
 assert.equal(validateProductionSpendReservation({result:"refused"}),"refused");
 assert.equal(validateProductionSpendReservation({result:"maybe"}),null);
 assert.equal(validateProductionSpendReservation(null),null);
 assert.equal(validateProductionSpendReservation("reserved"),null);
 // Usage-sync pricing: storage accrues per stored minute-month at the
 // 1080p top-of-range rate; delivery per delivered minute.
 assert.equal(estimateProductionStorageUsd(1000),3);
 assert.equal(estimateProductionStorageUsd(0),0);
 assert.equal(estimateProductionStorageUsd(-1),null);
});

test("provider-reported usage from the reconciliation sync governs the cap over the estimated ledger",async()=>{
 const synced=fixture(bytes);
 synced.state.providerReported=99.99;
 assert.equal(await runProductionReviewedReel(synced.options),"held");
 assert.equal(synced.calls.filter(x=>x==="claim").length,0);
 assert.equal(synced.calls.filter(x=>x==="provider_create").length,0);
 const under=fixture(bytes);
 under.state.providerReported=50;
 assert.equal(await runProductionReviewedReel(under.options),"transferred");
});

test("an ambiguous outcome leaves its spend reservation outstanding and it keeps counting against headroom",async()=>{
 const d=fixture(bytes,{env:{HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"0.02"},transferThrows:true});
 await assert.rejects(runProductionReviewedReel(d.options));
 // Nothing settled, and the reservation was NOT released on a guess.
 assert.equal(d.state.spend,0);
 assert.equal(d.state.reserved,estimateProductionSubmissionUsd());
 assert.equal(d.calls.filter(x=>x==="spend_release_submission").length,0);
 // The outstanding hold consumes the remaining headroom: a moderation
 // job for the same post is refused before any provider call.
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"held");
 assert.equal(d.calls.filter(x=>x==="provider_moderate").length,0);
});

test("a claim that returns no work releases its reservation: the hold was provably unspent",async()=>{
 const d=fixture(bytes);
 d.state.claimable=false;
 assert.equal(await runProductionReviewedReel(d.options),"held");
 assert.equal(d.calls.filter(x=>x==="spend_reserve_submission").length,1);
 assert.equal(d.calls.filter(x=>x==="spend_release_submission").length,1);
 assert.equal(d.state.reserved,0);
 assert.equal(d.state.spend,0);
});

test("concurrent workers cannot both spend the same headroom: the losing reservation is refused atomically",async()=>{
 // One shared ledger, two posts, cap $0.02. Worker A reserves its
 // submission estimate and its transfer is parked mid-flight; worker B
 // reads a snapshot taken before A's reservation (the classic race), so
 // B's local pre-call check passes — the ledger's atomic reserve is the
 // only thing that can refuse B, and it does.
 const postB="97f13236-c527-4590-aced-2b2f6a9d8063";
 const ledger={spend:0,reserved:0,entries:new Map()},rows=new Map();
 const makeClient=(pid,snapshotReserved)=>({storage:{async getBucket(name){return {data:{id:name,public:false}};}},
  async rpc(name,args){
   if(name==="read_production_mux_spend")return {data:{month:productionSpendMonth(),estimated_spend_usd:ledger.spend,provider_reported_usd:null,submissions:0,reserved_usd:snapshotReserved??ledger.reserved,lifetime_submissions:0}};
   if(name==="reserve_production_mux_spend"){
    const k=args.p_post+":"+args.p_kind,existing=ledger.entries.get(k);
    if(existing?.state==="recorded")return {data:{result:"already_recorded"}};
    if(existing?.state==="reserved")return {data:{result:"refused"}};
    if(ledger.spend+ledger.reserved+args.p_amount_usd>=args.p_cap_usd)return {data:{result:"refused"}};
    ledger.entries.set(k,{amount:args.p_amount_usd,state:"reserved"});ledger.reserved+=args.p_amount_usd;
    return {data:{result:"reserved"}};
   }
   if(name==="release_production_mux_spend"){
    const k=args.p_post+":"+args.p_kind,existing=ledger.entries.get(k);
    if(existing?.state==="reserved"){existing.state="released";ledger.reserved-=existing.amount;}
    return {data:true};
   }
   if(name==="record_production_mux_spend"){
    const k=args.p_post+":"+args.p_kind,existing=ledger.entries.get(k);
    if(existing?.state==="recorded")return {data:existing.amount===args.p_amount_usd};
    if(existing?.state==="reserved"){if(existing.amount!==args.p_amount_usd)return {data:false};existing.state="recorded";ledger.reserved-=existing.amount;}
    else ledger.entries.set(k,{amount:args.p_amount_usd,state:"recorded"});
    ledger.spend+=args.p_amount_usd;return {data:true};
   }
   if(name==="claim_reviewed_reel_work"){
    if(rows.has(pid))return {data:null};
    const row={state:"claimed",post_id:pid,owner_id:owner,fence,source_id:sourceId,source_reference:bucket+"/"+owner+"/"+sourceId+".mp4",source_bytes:bytes.length,approved_sha256:hash(bytes)};
    rows.set(pid,row);return {data:{...row}};
   }
   if(name==="read_reviewed_reel_work")return {data:rows.has(pid)?{...rows.get(pid)}:null};
   if(name==="advance_reviewed_reel_work"){
    const row=rows.get(pid);if(!row||row.state!==args.p_expected)return {data:false};
    row.state=args.p_next;if(args.p_next==="issued")row.upload_id=args.p_value;
    return {data:true};
   }
   assert.fail("Unexpected RPC "+name);
  }});
 let releaseTransfer;const transferGate=new Promise(resolve=>{releaseTransfer=resolve;});
 let bProviderCalls=0;
 const providerFor=(pid)=>({
  async create(id){assert.equal(id,pid);if(pid===postB)bProviderCalls+=1;return {uploadId};}
  ,async transfer(){if(pid===postB){bProviderCalls+=1;return true;}await transferGate;return true;}
  ,async asset(){return {assetId,playbackId};}
  ,async moderate(){return modId;}
  ,async moderation(){return "human_review";}
 });
 const base={env:environment({HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"0.02"}),verifyProviderIdentity:async({authorizedEnvironmentId})=>authorizedEnvironmentId,
  download:async()=>bytes,inspect:async()=>({state:"verified",sha256:hash(bytes),duration_ms:5000,width:720,height:1280,audio:true})};
 const aRun=runProductionReviewedReel({...base,mode:"upload",postId,createClient:()=>makeClient(postId),providerFactory:()=>providerFor(postId)});
 // Wait until A actually holds its reservation.
 for(let i=0;i<100&&ledger.reserved===0;i++)await new Promise(r=>setImmediate(r));
 assert.equal(ledger.reserved,estimateProductionSubmissionUsd());
 // B reads the stale snapshot (reserved_usd 0): its local check passes,
 // but the atomic reserve refuses because A's hold is real.
 const bResult=await runProductionReviewedReel({...base,mode:"upload",postId:postB,createClient:()=>makeClient(postB,0),providerFactory:()=>providerFor(postB)});
 assert.equal(bResult,"held");
 assert.equal(bProviderCalls,0);
 releaseTransfer();
 assert.equal(await aRun,"transferred");
 assert.equal(ledger.spend,estimateProductionSubmissionUsd());
 assert.equal(ledger.reserved,0);
});

test("automated AI moderation: a clean scan is machine-approved into the publication pipeline without staff review",async()=>{
 const d=fixture(bytes,{env:{HOOPREELS_PRODUCTION_AUTO_PUBLISH_ENABLED:"true",HOOPREELS_DURABLE_PUBLICATION_ENABLED:"true"}});
 assert.equal(await runProductionReviewedReel(d.options),"transferred");
 // The provider was created with production automation on, under the
 // production caption label (generated captions feed the transcript scan).
 assert.equal(d.state.autoPublish,true);
 assert.equal(d.state.autoPublishCaptionLabel,"hoopcheck-production-reel-scan");
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"moderation_submitted");
 assert.equal(d.state.lastRequireCaptions,true);
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"machine_approved");
 assert.equal(d.state.lastAllowAutomation,true);
 assert.equal(d.state.machineApproved,true);
 assert.equal(d.calls.filter(x=>x==="finalize_clean_scan").length,1);
 // A further poll does not finalize twice and does not re-approve.
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"human_review");
 assert.equal(d.calls.filter(x=>x==="finalize_clean_scan").length,1);
});

test("uncertain or flagged scans stay in the staff lane even with automation on",async()=>{
 const autoEnv={HOOPREELS_PRODUCTION_AUTO_PUBLISH_ENABLED:"true",HOOPREELS_DURABLE_PUBLICATION_ENABLED:"true"};
 const uncertain=fixture(bytes,{env:autoEnv,moderationResult:"human_review"});
 assert.equal(await runProductionReviewedReel(uncertain.options),"transferred");
 assert.equal(await runProductionReviewedReel({...uncertain.options,mode:"moderation"}),"moderation_submitted");
 assert.equal(await runProductionReviewedReel({...uncertain.options,mode:"moderation"}),"human_review");
 assert.equal(uncertain.state.machineApproved,false);
 assert.equal(uncertain.calls.filter(x=>x==="finalize_clean_scan").length,0);
 const flagged=fixture(bytes,{env:autoEnv,moderationResult:"flagged"});
 assert.equal(await runProductionReviewedReel(flagged.options),"transferred");
 assert.equal(await runProductionReviewedReel({...flagged.options,mode:"moderation"}),"moderation_submitted");
 assert.equal(await runProductionReviewedReel({...flagged.options,mode:"moderation"}),"flagged");
 assert.equal(flagged.state.machineApproved,false);
 assert.equal(flagged.calls.filter(x=>x==="finalize_clean_scan").length,0);
});

test("automation stays off unless the durable publication gate is also on",async()=>{
 const d=fixture(bytes,{env:{HOOPREELS_PRODUCTION_AUTO_PUBLISH_ENABLED:"true"}});
 assert.equal(await runProductionReviewedReel(d.options),"transferred");
 assert.equal(d.state.autoPublish,false);
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"moderation_submitted");
 assert.equal(await runProductionReviewedReel({...d.options,mode:"moderation"}),"human_review");
 assert.equal(d.state.lastAllowAutomation,false);
 assert.equal(d.state.machineApproved,false);
});

test("the generic reviewed runner refuses the production origin outright",async()=>{
 let clientCreations=0;
 const env={HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED:"true",HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED:"true",
  NEXT_PUBLIC_SUPABASE_URL:productionProjectOrigin,HOOPCHECK_APPROVED_REEL_MEDIA_PROJECT_URL:productionProjectOrigin,
  SUPABASE_SERVICE_ROLE_KEY:key};
 await assert.rejects(runGenericReelWorker({env,mode:"upload",postId,
  createClient:()=>{clientCreations+=1;throw Error("must not create a client");}}),
  /Production Reel processing runs only through the production worker/);
 assert.equal(clientCreations,0);
});

// Disconnected source-only Free operator contract; paid worker stays unchanged.
import "./test-free-reviewed-operator.mjs";
