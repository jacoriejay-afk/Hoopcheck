import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {runFreeReviewedReelOperator} from "../lib/hoopreels/free-reviewed-operator.mjs";
import {runProductionReviewedReel} from "../lib/hoopreels/production-reviewed-worker.mjs";
const id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"), revision="3fc38748afead8bc22c8bb7a52f463b2563178ef";
const bytes=Buffer.from("synthetic fixture bytes"),sha=createHash("sha256").update(bytes).digest("hex");
const post=id(1),owner=id(2),source=id(3),reservation=id(4),fence=id(5),uploadId="upload12345",assetId="asset12345",playbackId="playback12345",jobId="robots12345";
const permissions=["video:read","video:write","robots:read","robots:write"];
const fields=["reservation_id","authorization_id","run_id","revision","post_id","owner_id","source_id","source_sha256","mode"];
const pickPin=c=>Object.fromEntries(fields.map(k=>[k,c[k]]));
function fixture(){
 let clock=1_000_000,scope=null,baseRow=null,active=null,app=null,seq=50;
 const receipts=new Map(),used=new Set(),events=[],calls={create:0,transfer:0,moderate:0,asset:0,moderation:0,whoami:0,app:0,open:0,reserve:0,adopt:0,release:0,finalize:0};
 const flags={ready:true,captions:true,expiryDuringAsset:false,identityOrg:"02ggfl",loseCreate:false,loseTransfer:false,loseModerate:false,wrongLease:false,nullClaim:false,alterReceiptAfterCreate:false,expireAfterCreate:false,alterAppFence:false,wrongAsset:false,revokeAfterBurn:false};
 const pin=(mode,patch={})=>({reservation_id:reservation,authorization_id:id(++seq),run_id:String(10_000+seq),revision,post_id:post,owner_id:owner,source_id:source,source_sha256:sha,mode,...patch});
 const prepare=(p,patch={})=>{const q={pin:{...p},organization_id:"02ggfl",environment_id:"82rt25",environment_name:"Production",permissions:[...permissions],project_ref:"ucbdceaieyenljcwlhnj",generation:id(500+Number(p.run_id)%100),evidence_sha256:"a".repeat(64),approval_sha256:"b".repeat(64),writer_fence_sha256:"c".repeat(64),observed_ms:clock,expires_ms:clock+240000,cycle_start_ms:0,cycle_end_ms:10_000_000,provider_assets:0,provider_robots_units:2001,provider_delivery_minutes:0,plan:"free",payment_present:false,provider_caps_verified:true,complete_org_inventory:true,writers_exclusive_drained:true,directives_drained:true,owner_reviewed:true,app_source_current:true,privacy_current:true,auto_publish:true,publication_current:true,...patch};receipts.set(p.authorization_id,q);return q};
 const holder=c=>active&&active.invocation_id===c.invocation_id&&active.authorization_id===c.authorization_id;
 const row=c=>{if(!holder(c)||!baseRow)return null;return {...pickPin(c),invocation_id:c.invocation_id,generation:receipts.get(c.authorization_id).generation,...baseRow}};
 const coordinator={
  async readApproval(c){const r=receipts.get(c.authorization_id);return r?structuredClone(r):null},
  async openAuthorization(c){
   calls.open++;events.push("open");
   if(used.has(c.authorization_id)||active)return null;used.add(c.authorization_id);
   if(c.mode==="upload"){
    if(baseRow||c.source_sha256!==sha)return null;scope=pickPin(c);baseRow={fence:null,phase:"reserved",upload_id:null,asset_id:null,playback_id:null,job_id:null,slot_held:true,robots_units_held:1300};calls.reserve++;events.push("reserve");
   }else{
    if(!baseRow||!["transferring","transferred","asset_confirmed","job_acknowledged"].includes(baseRow.phase)||["reservation_id","post_id","owner_id","source_id","source_sha256","revision"].some(k=>c[k]!==scope[k]))return null;
    calls.adopt++;events.push("adopt");
   }
   active={...c};return row(c);
  },
  async readReservation(c){return row(c)},
  async bindClaim(c,a){if(!holder(c)||baseRow.phase!=="reserved"||a.source_sha256!==sha||a.fence!==fence)return null;baseRow={...baseRow,phase:"bound",fence:a.fence};events.push("bind");return row(c)},
  async burn(c,a){
   if(!holder(c)||baseRow.phase!==a.expected||a.fence!==fence||receipts.get(c.authorization_id).expires_ms<=clock)return null;
   baseRow={...baseRow,phase:a.next};events.push("burn:"+a.kind);if(flags.revokeAfterBurn)receipts.get(c.authorization_id).privacy_current=false;return row(c);
  },
  async record(c,a){if(!holder(c)||baseRow.phase!==a.expected||a.fence!==fence)return null;
   const changed=Object.fromEntries(["upload_id","asset_id","playback_id","job_id"].filter(k=>Object.hasOwn(a,k)).map(k=>[k,a[k]]));
   baseRow={...baseRow,...changed,phase:a.next};events.push("record:"+a.kind);return row(c)},
  async releaseNoEffect(c,a){calls.release++;if(!holder(c)||baseRow.phase!=="reserved"||a.reason!=="claim_returned_null")return false;baseRow={...baseRow,phase:"released",slot_held:false,robots_units_held:0};return true},
  async retireAuthorization(c){if(holder(c)){events.push("retire");active=null}return true}
 };
 const appClient={async rpc(name,a){
  calls.app++;events.push("app:"+name+(a.p_next?":"+a.p_next:""));
  if(name==="claim_reviewed_reel_work"){
   if(flags.nullClaim)return {data:null,error:null};if(app)return {data:null,error:null};app={post_id:post,fence,state:"claimed",upload_id:null,asset_id:null,moderation_id:null};
   return {data:{...app,owner_id:owner,source_id:source,source_reference:"hoopfeed-private-videos/"+owner+"/"+source+".mp4",source_bytes:bytes.length,approved_sha256:flags.wrongLease?"f".repeat(64):sha},error:null};
  }
  if(name==="read_reviewed_reel_work")return {data:app?{...app,fence:flags.alterAppFence?id(999):app.fence}:null,error:null};
  if(name==="advance_reviewed_reel_work"){
   if(app?.state!==a.p_expected||app.fence!==a.p_fence)return {data:false,error:null};app.state=a.p_next;
   if(a.p_next==="issued")app.upload_id=a.p_value;
   if(a.p_next==="moderation_creating")app.asset_id=a.p_value;
   if(a.p_next==="moderation_submitted")app.moderation_id=a.p_value;
   return {data:true,error:null};
  }
  if(name==="finalize_clean_reel_scan"){calls.finalize++;app.state="machine_approved";return {data:true,error:null}}
  throw Error("unexpected RPC");
 }};
 const provider={
  async create(){calls.create++;events.push("provider:create");if(flags.loseCreate)throw Error("simulated lost POST");if(flags.alterReceiptAfterCreate){const r=receipts.get(active.authorization_id);r.writer_fence_sha256="f".repeat(64)}if(flags.expireAfterCreate)clock+=300000;return {uploadId,url:"https://not-used.example/upload"}},
  async transfer(){calls.transfer++;events.push("provider:transfer");if(flags.loseTransfer)throw Error("simulated lost PUT");return true},
  async asset(p,u,{requireGeneratedCaptions}={}){calls.asset++;events.push("provider:asset");assert.equal(p,post);assert.equal(u,uploadId);
   if(flags.expiryDuringAsset)clock+=300000;
   if(!flags.ready||(requireGeneratedCaptions&&!flags.captions))return null;
   return {assetId:flags.wrongAsset?"otherasset1":assetId,playbackId}},
  async moderate(a){calls.moderate++;events.push("provider:moderate");assert.equal(a,assetId);if(flags.loseModerate)throw Error("simulated lost job POST");return jobId},
  async moderation(a,j,{allowAutomation}){calls.moderation++;assert.equal(a,assetId);assert.equal(j,jobId);return allowAutomation?"machine_clean":"human_review"}
 };
 const config=()=>({origin:"https://ucbdceaieyenljcwlhnj.supabase.co",project_ref:"ucbdceaieyenljcwlhnj",revision,pilot_owner_id:owner,private_bucket:true,preflight_approved:true,worker_enabled:true,provider_approved:true,pilot_owner_current:true,paid_route_disabled:true,isolated_auto_publish:false,auto_publish:true,durable_publication:true});
 const run=(p,patch={})=>runFreeReviewedReelOperator({enabled:true,pin:p,expectedRevision:revision,coordinator,appClient,reviewedProvider:provider,
  readWhoami:async()=>{calls.whoami++;return{organization_id:flags.identityOrg,organization_name:"HoopCheck",environment_id:"82rt25",environment_name:"Production",environment_type:"production",permissions}},
  assertProduction:config,download:async()=>Buffer.from(bytes),inspect:async()=>({state:"verified",sha256:sha,duration_ms:1000,width:1920,height:1080,audio:true}),now:()=>clock,...patch});
 return {pin,prepare,run,calls,events,flags,config,coordinator,appClient,provider,state:()=>baseRow,app:()=>app,active:()=>active,clock:()=>clock,advance:n=>clock+=n};
}
test("default-dark, exact revision and authoritative plan/scope refuse before claim or provider",async()=>{
 const f=fixture(),p=f.pin("upload");f.prepare(p);
 assert.equal(await f.run(p,{enabled:false}),"held");assert.equal(await f.run(p,{expectedRevision:"e".repeat(40)}),"held");assert.equal(f.calls.open,0);
 for(const patch of [{plan:"payg"},{payment_present:true},{complete_org_inventory:false},{writers_exclusive_drained:false},{directives_drained:false},{privacy_current:false},{expires_ms:f.clock()-1},{provider_delivery_minutes:100000},{provider_assets:10},{provider_robots_units:98701},{organization_id:"wrong"},{app_source_current:false}]){
  const q=f.pin("upload");f.prepare(q,patch);assert.equal(await f.run(q),"held");
 }
 assert.equal(f.calls.open,0);assert.equal(f.calls.app,0);assert.equal(f.calls.create,0);
});
test("actual existing reviewed upload core: one combined reservation, exact claim and ordered provider burns",async()=>{
 const f=fixture(),p=f.pin("upload");f.prepare(p);assert.equal(await f.run(p),"transferred");
 assert.equal(f.calls.reserve,1);assert.equal(f.calls.create,1);assert.equal(f.calls.transfer,1);assert.equal(f.calls.moderate,0);
 assert.equal(f.state().phase,"transferred");assert.equal(f.state().slot_held,true);assert.equal(f.state().robots_units_held,1300);
 const e=f.events;for(const [a,b] of [["reserve","app:claim_reviewed_reel_work"],["bind","app:advance_reviewed_reel_work:creating"],["app:advance_reviewed_reel_work:creating","burn:create_upload"],["burn:create_upload","provider:create"],["record:upload_issued","app:advance_reviewed_reel_work:issued"],["app:advance_reviewed_reel_work:transferring","burn:transfer_upload"],["burn:transfer_upload","provider:transfer"],["record:transfer_confirmed","app:advance_reviewed_reel_work:transferred"]])assert.ok(e.indexOf(a)>=0&&e.indexOf(a)<e.indexOf(b),a+" before "+b);
 assert.equal(await f.run(p),"held");assert.equal(f.calls.create,1);assert.equal(f.calls.transfer,1);assert.equal(f.calls.reserve,1);
});
test("fresh continuation adopts same reservation; pending asset/captions and expiry never create a moderation job",async()=>{
 const f=fixture();let p=f.pin("upload");f.prepare(p);assert.equal(await f.run(p),"transferred");
 f.flags.captions=false;p=f.pin("moderation");f.prepare(p);assert.equal(await f.run(p),"processing");assert.equal(f.calls.moderate,0);
 assert.equal(await f.run(p),"held");assert.equal(f.calls.moderate,0);
 f.flags.expiryDuringAsset=true;p=f.pin("moderation");f.prepare(p);assert.equal(await f.run(p),"held");assert.equal(f.state().phase,"transferred");
 assert.equal(f.calls.moderate,0);f.flags.expiryDuringAsset=false;f.flags.captions=true;
 p=f.pin("moderation");f.prepare(p);assert.equal(await f.run(p),"moderation_submitted");assert.equal(f.calls.moderate,1);assert.equal(f.calls.reserve,1);assert.equal(f.state().robots_units_held,1300);
 assert.equal(await f.run(p),"held");assert.equal(f.calls.moderate,1);
 p=f.pin("moderation");f.prepare(p);assert.equal(await f.run(p),"machine_approved");assert.equal(f.calls.finalize,1);assert.equal(f.calls.moderate,1);assert.equal(f.calls.reserve,1);
});
test("lost upload creation is not replayed or released, fresh continuation cannot allocate again",async()=>{
 const f=fixture();f.flags.loseCreate=true;let p=f.pin("upload");f.prepare(p);assert.equal(await f.run(p),"requires_reconciliation");
 assert.equal(f.state().phase,"creating");assert.equal(f.calls.release,0);assert.equal(f.calls.create,1);
 p=f.pin("moderation");f.prepare(p);assert.equal(await f.run(p),"held");p=f.pin("upload");f.prepare(p);assert.equal(await f.run(p),"held");
 assert.equal(f.calls.create,1);assert.equal(f.calls.transfer,0);assert.equal(f.calls.reserve,1);
});
test("lost transfer uses only real existing-core exact ready asset recovery; no retry or premature moderation",async()=>{
 const f=fixture();f.flags.loseTransfer=true;let p=f.pin("upload");f.prepare(p);assert.equal(await f.run(p),"requires_reconciliation");assert.equal(f.state().phase,"transferring");
 f.flags.ready=false;p=f.pin("moderation");f.prepare(p);assert.equal(await f.run(p),"processing");assert.equal(f.calls.transfer,1);assert.equal(f.calls.moderate,0);
 f.flags.ready=true;p=f.pin("moderation");f.prepare(p);assert.equal(await f.run(p),"transferred");assert.equal(f.state().phase,"asset_confirmed");assert.equal(f.calls.moderate,0);
 p=f.pin("moderation");f.prepare(p);assert.equal(await f.run(p),"moderation_submitted");assert.equal(f.calls.moderate,1);assert.equal(f.calls.transfer,1);assert.equal(f.calls.reserve,1);
});
test("consent revoked immediately after atomic burn prevents external effect and does not refund the consumed fence",async()=>{
 const f=fixture();f.flags.revokeAfterBurn=true;const p=f.pin("upload");f.prepare(p);
 assert.equal(await f.run(p),"requires_reconciliation");assert.equal(f.calls.create,0);assert.equal(f.state().phase,"creating");assert.equal(f.calls.release,0);
});
test("fresh continuation with exhausted Robots baseline cannot perform new provider POST",async()=>{
 const f=fixture();let p=f.pin("upload");f.prepare(p);assert.equal(await f.run(p),"transferred");
 p=f.pin("moderation");f.prepare(p,{provider_robots_units:98701});assert.equal(await f.run(p),"requires_reconciliation");
 assert.equal(f.calls.moderate,0);assert.equal(f.state().phase,"asset_confirmed");assert.equal(f.calls.release,0);assert.equal(f.calls.reserve,1);
});
test("lost moderation POST is never repeated by later protected approval",async()=>{
 const f=fixture();let p=f.pin("upload");f.prepare(p);assert.equal(await f.run(p),"transferred");
 f.flags.loseModerate=true;p=f.pin("moderation");f.prepare(p);assert.equal(await f.run(p),"requires_reconciliation");assert.equal(f.state().phase,"moderating");
 p=f.pin("moderation");f.prepare(p);assert.equal(await f.run(p),"held");assert.equal(f.calls.moderate,1);assert.equal(f.calls.release,0);
});
test("wrong org, drifted/expired plan after provider acknowledgment, wrong lease and app fence hold without repeat",async()=>{
 for(const flag of ["identityOrg","alterReceiptAfterCreate","expireAfterCreate","wrongLease"]){
  const f=fixture();f.flags[flag]=flag==="identityOrg"?"other":true;const p=f.pin("upload");f.prepare(p);assert.equal(await f.run(p),"requires_reconciliation",flag);assert.equal(f.calls.transfer,0);assert.equal(f.calls.release,0);
  if(["alterReceiptAfterCreate","expireAfterCreate"].includes(flag)){assert.equal(f.calls.create,1);assert.equal(f.state().phase,"issued")}else assert.equal(f.calls.create,0);
 }
 const f=fixture();let p=f.pin("upload");f.prepare(p);assert.equal(await f.run(p),"transferred");f.flags.alterAppFence=true;
 p=f.pin("moderation");f.prepare(p);assert.equal(await f.run(p),"held");assert.equal(f.calls.moderate,0);assert.equal(f.calls.asset,0);
 p=f.pin("moderation",{source_sha256:"d".repeat(64)});f.prepare(p);assert.equal(await f.run(p),"held");assert.equal(f.calls.moderate,0);
});
test("only null pre-provider claim releases and authorization holder cannot retire another invocation",async()=>{
 const f=fixture();f.flags.nullClaim=true;const p=f.pin("upload");f.prepare(p);assert.equal(await f.run(p),"held");assert.equal(f.calls.release,1);assert.equal(f.calls.create,0);assert.equal(await f.run(p),"held");assert.equal(f.calls.reserve,1);
 const g=fixture(),q=g.pin("upload");g.prepare(q);const results=await Promise.all([g.run(q),g.run(q)]);assert.ok(results.includes("transferred")&&results.includes("held"));assert.equal(g.calls.reserve,1);assert.equal(g.calls.create,1);assert.equal(g.calls.transfer,1);
});
test("exact current paid production worker still refuses zero cap before DB/provider",async()=>{
 const env={HOOPREELS_PRODUCTION_PREFLIGHT_APPROVED:"true",HOOPREELS_REVIEWED_MEDIA_WORKER_ENABLED:"true",HOOPREELS_REVIEWED_MEDIA_PROVIDER_APPROVED:"true",HOOPREELS_DIRECT_MUX_BUDGET_APPROVED:"true",HOOPREELS_PRODUCTION_MONTHLY_CAP_USD:"0"};
 let calls=0;assert.equal(await runProductionReviewedReel({env,mode:"upload",postId:post,createClient:()=>{calls++;throw Error("forbidden")},providerFactory:()=>{calls++;throw Error("forbidden")},request:async()=>{calls++;throw Error("forbidden")}}),"held");assert.equal(calls,0);
});
