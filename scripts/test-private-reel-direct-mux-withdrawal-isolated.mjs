import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const worker=readFileSync(new URL("../supabase/candidates/hoopreels_direct_worker_review_only.sql",import.meta.url),"utf8");
const withdrawal=readFileSync(new URL("../supabase/candidates/hoopreels_direct_mux_withdrawal_review_only.sql",import.meta.url),"utf8");
const snapshot=readFileSync(new URL("../supabase/candidates/hoopreels_direct_mux_partial_snapshot_review_only.sql",import.meta.url),"utf8");
const partialCleanup=readFileSync(new URL("../supabase/candidates/hoopreels_direct_mux_partial_cleanup_review_only.sql",import.meta.url),"utf8");
const subjects=readFileSync(new URL("../supabase/candidates/hoopreels_direct_subject_registry_review_only.sql",import.meta.url),"utf8");
const candidate=readFileSync(new URL("../supabase/candidates/hoopreels_private_draft_intake_review_only.sql",import.meta.url),"utf8");
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const OWNER="0f7beccd-4498-4ab8-830a-37ad1e4a2ad5", OTHER="aa7beccd-4498-4ab8-830a-37ad1e4a2ad5";
const DRAFT="1f7beccd-4498-4ab8-830a-37ad1e4a2ad5", SECOND="2f7beccd-4498-4ab8-830a-37ad1e4a2ad5", THIRD="3f7beccd-4498-4ab8-830a-37ad1e4a2ad5";
const OBJECT="4f7beccd-4498-4ab8-830a-37ad1e4a2ad5", BUCKET="hoopreels-private-drafts";
for(const stage of ["issued","moderated","creating","transferring","transferred","moderation_creating"]) test("direct withdrawal at "+stage+" uses exact service-only leases and durable terminal proofs",async()=>{
 const db=new PGlite();
 try{
 await db.exec(`
 create role anon;create role authenticated;create role service_role;
 create schema auth;create schema storage;create schema hoopcheck_security;
 create schema hoopcheck_deletion_private;create schema hoopcheck_reel_submission_private;
 grant usage on schema auth,storage,hoopcheck_reel_submission_private to authenticated,anon,service_role;
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('fixture.uid',true),'')::uuid $$;
 create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('fixture.claims',true),''),'{}')::jsonb $$;
 create function public.confirm_active_account_session() returns boolean language sql stable as $$ select current_setting('fixture.active',true)='yes' $$;
 create function hoopcheck_security.mfa_satisfied() returns boolean language sql stable as $$ select current_setting('fixture.mfa',true)='yes' $$;
 create function public.can_use_unified_hoopfeed() returns boolean language sql stable as $$ select current_setting('fixture.entitled',true)='yes' $$;
 create table auth.users(id uuid primary key);
 insert into auth.users values ('${OWNER}'),('${OTHER}');
 create table public.profiles(id uuid primary key,account_type text,is_adult boolean,moderation_status text);
 insert into public.profiles values ('${OWNER}','player',true,'normal'),('${OTHER}','player',true,'normal');
 create table public.account_deletion_requests(user_id uuid,status text);
 create table hoopcheck_deletion_private.frozen_accounts(owner_id uuid);
 create table hoopcheck_reel_submission_private.config(singleton boolean primary key,enabled boolean,worker_enabled boolean not null default false,lifetime_budget int not null default 0,lifetime_used int not null default 0);
 insert into hoopcheck_reel_submission_private.config(singleton,enabled) values(true,true);
 create table hoopcheck_reel_submission_private.requests(owner_id uuid,created_at timestamptz,post_id uuid);
 create table public.membership_authorizations(user_id uuid,plan text,status text,access_status text,current_period_end timestamptz);
 insert into public.membership_authorizations values ('${OWNER}','premium','active','active',null);
 create table hoopcheck_reel_submission_private.owner_pilot_intake(singleton boolean primary key,enabled boolean,owner_id uuid,accepted_count integer);
 insert into hoopcheck_reel_submission_private.owner_pilot_intake values(true,true,'${OWNER}',0);
 create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
 create table storage.objects(id uuid primary key,bucket_id text,name text,owner_id text,metadata jsonb,version text,updated_at timestamptz,archived_at timestamptz,is_delete_marker boolean,unique(bucket_id,name));
 grant select,insert,update,delete on storage.objects to authenticated,anon;
 alter table storage.objects enable row level security;
 -- Even with a generic policy, the new bucket must deny reads and edits.
 create policy fixture_generic_access on storage.objects for all to authenticated,anon using(true) with check(true);
 `);
 await db.exec(candidate);
 await db.exec(subjects);
 await db.exec(worker);
 await db.exec("alter table hoopcheck_reel_submission_private.config add column publication_enabled boolean not null default false");
 await db.exec(withdrawal);
 await db.exec(snapshot);
 await db.exec(partialCleanup);
 const set=(k,v)=>db.query("select set_config($1,$2,false)",["fixture."+k,v]);
 const as=async(id,role="authenticated")=>{await db.exec("reset role");await set("uid",id);await set("claims",JSON.stringify({role}));await set("active","yes");await set("mfa","yes");await set("entitled","yes");await db.exec(role==="anon"?"set role anon":role==="service_role"?"set role service_role":"set role authenticated");};
 const count=async()=>{await db.exec("reset role");return (await db.query("select accepted_count from hoopcheck_reel_submission_private.owner_pilot_intake")).rows[0].accepted_count;};
 const reserve=async(id=DRAFT,bytes=1213,rights=true)=> (await db.query("select public.my_direct_reel_draft('reserve',$1,$2,44123,$3) as r",[id,bytes,rights])).rows[0].r;
 const confirm=async(id=DRAFT)=>(await db.query("select public.my_direct_reel_draft('confirm',$1) as r",[id])).rows[0].r;
 const path=id=>OWNER+"/"+id+".mp4";
 const insert=(id=DRAFT,owner=OWNER,bytes=1213,ver="v1")=>db.query(
  "insert into storage.objects values($1,$2,$3,$4,$5,$6,clock_timestamp(),null,false)",
  [OBJECT,BUCKET,path(id),owner,JSON.stringify({size:bytes,mimetype:"video/mp4"}),ver]);

 const deny={code:"42501"}, hash="b".repeat(64), stamp="2026-12-20T16:00:00Z";
 const grant=(rights=true,processing=true,version="reel-direct-processing-v1")=>db.query("select public.consent_my_direct_reel_processing($1,$2,$3,$4) r",[DRAFT,rights,processing,version]).then(r=>r.rows[0].r);
 const inspect=({owner=OWNER,object=OBJECT,version="v1",sha=hash,ms=40122,audio=true}={})=>db.query("select public.record_inspected_direct_reel_subject($1,$2,$3,$4,$5,1213,$6,$7,720,1280,$8) r",[owner,DRAFT,object,version,stamp,sha,ms,audio]).then(r=>r.rows[0].r);
 await db.exec("update hoopcheck_reel_submission_private.owner_pilot_intake set direct_draft_enabled=true");
 await as(OWNER);
 assert.equal(await grant(),false,"unstaged");
 assert.deepEqual(await reserve(),{id:DRAFT,state:"awaiting_upload"});
 await db.exec("reset role");
 await db.query("insert into storage.objects values($1,$2,$3,$4,$5,'v1',$6,null,false)",[OBJECT,BUCKET,path(DRAFT),OWNER,JSON.stringify({size:1213,mimetype:"video/mp4"}),stamp]);
 await as(OWNER);
 assert.deepEqual(await confirm(),{id:DRAFT,state:"staged_private"});
 assert.equal(await grant(false),false);
 assert.equal(await grant(true,false),false);
 assert.equal(await grant(true,true,"legacy-consent"),false);
 await assert.rejects(inspect(),deny);
 await as(OWNER,"service_role");assert.equal(await inspect(),null,"consumer processing consent required, not inferred");
 await as(OTHER);assert.equal(await grant(),false,"no foreign consent");
 await as(OWNER);assert.equal(await grant(),true);assert.equal(await grant(),true);
 await assert.rejects(db.query("select * from hoopcheck_reel_submission_private.reel_subject_registry"),deny);
 await as(OWNER,"service_role");
 for(const args of [{owner:OTHER},{object:OTHER},{version:"replaced"},{sha:"wrong"},{ms:60001},{audio:null}])assert.equal(await inspect(args),null);
 const id=await inspect();assert.match(id,/^[0-9a-f-]{36}$/);assert.notEqual(id,DRAFT);

 const claim=() => db.query("select public.claim_reviewed_direct_reel_work($1) r",[id]).then(r=>r.rows[0].r);
 const read=() => db.query("select public.read_reviewed_direct_reel_work($1) r",[id]).then(r=>r.rows[0].r);
 const advance=(f,from,to,v=null,extra=null)=>db.query("select public.advance_reviewed_direct_reel_work($1,$2,$3,$4,$5,$6) r",[id,f,from,to,v,extra]).then(r=>r.rows[0].r);
 assert.equal(await claim(),null);
 await as(OWNER);await assert.rejects(claim(),deny);
 await db.exec("reset role; update hoopcheck_reel_submission_private.config set direct_worker_enabled=true, worker_enabled=true");
 await as(OWNER,"service_role");assert.equal(await claim(),null,"no budget");
 await db.exec("reset role; update hoopcheck_reel_submission_private.config set lifetime_budget=1; update storage.objects set version='replaced'");
 await as(OWNER,"service_role");assert.equal(await claim(),null,"no changed version");
 await db.exec("reset role; update storage.objects set version='v1'");
 await as(OWNER,"service_role");
 const lease=await claim();assert.equal(lease.source_kind,"direct_draft");assert.equal(lease.post_id,id);assert.equal(lease.draft_id,DRAFT);
 assert.equal(lease.source_reference,BUCKET+"/"+path(DRAFT));assert.equal(lease.source_id,OBJECT);assert.equal(lease.storage_version,"v1");
 assert.equal(lease.source_bytes,1213);assert.equal(lease.approved_sha256,hash);assert.deepEqual(await read(),lease);
 assert.equal(await claim(),null,"retry does not reserve another job");await assert.rejects(db.query("select * from hoopcheck_reel_submission_private.direct_work"),deny);
 assert.equal(await advance(DRAFT,"claimed","creating",hash),false,"stale fence");
 const bind=(f=lease.fence,project="Isolated-A")=>db.query("select public.bind_direct_reel_mux_test_environment($1,$2,$3) r",[id,f,project]).then(r=>r.rows[0].r);
 const verifyBinding=(project="Isolated-A")=>db.query("select public.verify_direct_reel_mux_test_environment($1,$2) r",[id,project]).then(r=>r.rows[0].r);
 const take=(project="Isolated-A")=>db.query("select public.claim_direct_reel_mux_withdrawal($1,$2) r",[id,project]).then(r=>r.rows[0].r);
 const check=(l,project="Isolated-A")=>db.query("select public.verify_direct_reel_mux_withdrawal($1,$2,$3) r",[id,project,JSON.stringify(l)]).then(r=>r.rows[0].r);
 const finish=(l,p,project="Isolated-A")=>db.query("select public.confirm_direct_reel_mux_withdrawal($1,$2,$3,$4) r",[id,project,JSON.stringify(l),JSON.stringify(p)]).then(r=>r.rows[0].r);
 await assert.rejects(advance(lease.fence,"claimed","creating",hash),deny);
 assert.equal(await bind(DRAFT),false);
 assert.equal(await verifyBinding(),false);
 assert.equal(await bind(),true);
 assert.equal(await bind(),true);
 assert.equal(await verifyBinding(),true);
 assert.equal(await verifyBinding("isolated-a"),false,"opaque identity is case-sensitive");
 await db.exec("reset role; update public.membership_authorizations set status='expired'");
 await as(OWNER,"service_role");assert.equal(await verifyBinding(),false,"rechecks existing exact worker gate");
 await db.exec("reset role; update public.membership_authorizations set status='active'");
 await as(OWNER,"service_role");
 assert.equal(await bind(lease.fence,"isolated-b"),false);
 assert.equal(await take(),null);
 assert.equal(await advance(lease.fence,"claimed","creating",hash),true);
 if(["transferring","transferred","moderation_creating","moderated"].includes(stage)){
   assert.equal(await advance(lease.fence,"creating","issued","testUpload123"),true);
   assert.equal(await advance(lease.fence,"issued","transferring"),true);
 }
 if(["transferred","moderation_creating","moderated"].includes(stage))
   assert.equal(await advance(lease.fence,"transferring","transferred"),true);
 if(["moderation_creating","moderated"].includes(stage))
   assert.equal(await advance(lease.fence,"transferred","moderation_creating","testAsset123","testPlayback123"),true);
 if(stage==="moderated")
   assert.equal(await advance(lease.fence,"moderation_creating","moderation_submitted","rjob_test123"),true);
 await as(OTHER); await assert.rejects(take(),deny); await assert.rejects(verifyBinding(),deny);
 assert.equal((await db.query("select public.withdraw_my_direct_reel_draft($1) r",[DRAFT])).rows[0].r,false);
 await as(OWNER); await assert.rejects(check({}),deny); await assert.rejects(finish({},{}),deny);
 assert.equal((await db.query("select public.withdraw_my_direct_reel_draft($1) r",[DRAFT])).rows[0].r,true);
 await as(OWNER,"service_role"); assert.equal(await verifyBinding(),false,"owner withdrawal revokes provider boundary"); assert.equal(await take(),null);
 await db.exec("reset role; update hoopcheck_reel_submission_private.config set worker_enabled=false,direct_worker_enabled=false");
 await as(OWNER,"service_role");
 const partial=(project="Isolated-A")=>db.query("select public.inspect_direct_reel_mux_partial($1,$2) r",[id,project]).then(r=>r.rows[0].r);
 assert.equal(await partial(),null,"requiring in-flight quiescence");
 await db.exec("reset role; update hoopcheck_reel_submission_private.direct_drafts set withdrawn_at=clock_timestamp()-interval '16 minutes'");
 await as(OWNER);await assert.rejects(partial(),deny);
 await as(OWNER,"service_role");
 assert.equal(await partial("Isolated-B"),null,"exact provider scope required");
 const recovered=await partial();
 if(!["issued","moderated"].includes(stage)){
   assert.equal(recovered.state,stage);assert.equal(recovered.operator_quiescent,true);
   assert.equal(recovered.upload_id,stage==="creating"?null:"testUpload123");
   assert.equal(recovered.asset_id,stage==="moderation_creating"?"testAsset123":null);
   assert.equal(recovered.moderation_id,null);
   assert.equal(await take(),null,"partial observation is not a mutating cleanup lease");
   assert.deepEqual(await partial(),recovered,"read-only snapshot repeats immutably");
   const creating=stage==="creating",jobs=stage==="moderation_creating";
   const uploadId="testUpload123",assetId="testAsset123",jobId="rjob_test123";
   const plan=creating?{state:"cancel_exact_upload_then_recheck",uploadId,status:"waiting"}:
     {state:"delete_exact_asset_after_recheck",uploadId,assetId,jobId:jobs?jobId:null,...jobs&&{jobStatus:"completed"}};
   const action=creating?"cancel_upload":"delete_asset";
   const operation=(op,which=action,p=plan,permit=null,s=recovered,scope="Isolated-A")=>db.query(
    "select public.direct_reel_mux_partial_action($1,$2,$3,$4,$5,$6,$7) r",[op,id,scope,s,which,p,permit]).then(r=>r.rows[0].r);
   await as(OWNER);
   await assert.rejects(operation("reserve"),deny);
   await as(OWNER,"service_role");
   assert.equal(await operation("reserve",action,plan,null,recovered,"Isolated-B"),null);
   assert.equal(await operation("reserve",action,plan,null,{...recovered,source_sha256:"wrong"}),null);
   assert.equal(await operation("verify"),null);
   const permit=await operation("reserve");
   assert.equal(permit.action,action);assert.equal(permit.target,creating?uploadId:assetId);
   assert.equal(await operation("reserve"),null,"ambiguous response never allocates another permit");
   assert.equal(await operation("verify",action,plan,permit.id),true);
   assert.equal(await operation("verify",action,{...plan,uploadId:"otherUpload1"},permit.id),null);
   if(creating){
    const final={state:"verify_no_linked_asset",uploadId,status:"cancelled"};
    assert.equal(await operation("finish","finish_upload",{...final,uploadId:"otherUpload1"}),null);
    assert.equal(await operation("finish","finish_upload",final),true);
   }else if(stage==="transferring"){
    assert.equal(await operation("witness",action,null),null,"cannot reconcile during dispatch window");
    assert.equal(await operation("reconcile_absence"),null);
    await db.exec("reset role; update hoopcheck_reel_submission_private.direct_mux_partial_actions set reserved_at=clock_timestamp()-interval '2 minutes'");
    await as(OWNER,"service_role");
    assert.deepEqual(await operation("witness",action,null),plan,"only the exact prior target survives; no reusable permit");
    assert.equal(await operation("verify",action,plan,permit.id),null,"permit must have expired");
    assert.equal(await operation("reconcile_absence",action,{...plan,assetId:"otherAsset1"}),null);
    assert.equal(await operation("reconcile_absence"),true);
    assert.equal(await operation("witness",action,null),null,"closed case cannot be re-reconciled");
   }else assert.equal(await operation("finish",action,plan,permit.id),true);
   assert.equal(await operation("reserve"),null,"durably closed");
   return;
 }
 if(stage==="issued"){
   assert.equal(recovered.state,"creating");assert.equal(recovered.upload_id,null);
   assert.equal(recovered.reel_id,id);assert.equal(recovered.fence,lease.fence);assert.equal(recovered.operator_quiescent,true);
   assert.deepEqual(await partial(),recovered,"read-only cannot allocate or change the lease");
   assert.equal(await take(),null,"observation alone does not authorize a delete");
 }else assert.equal(recovered,null,"terminal work uses the existing cleanup lease");
 if(stage==="issued"){
   assert.equal(await take(),null,"creating ambiguity cannot be cleaned");
   assert.equal(await advance(lease.fence,"creating","issued","testUpload123"),true,"acknowledge exact issued identity despite withdrawal");
 }
 assert.equal(await take("isolated-b"),null);
 const cleanup=await take();assert.equal(cleanup.reel_id,id);assert.equal(cleanup.owner_id,OWNER);
 assert.equal(cleanup.draft_id,DRAFT);assert.equal(cleanup.fence,lease.fence);assert.equal(cleanup.upload_id,"testUpload123");
 assert.equal(cleanup.asset_id,stage==="moderated"?"testAsset123":null);assert.equal(cleanup.moderation_id,stage==="moderated"?"rjob_test123":null);assert.equal(cleanup.test_asset,true);
 assert.deepEqual(await take(),cleanup);assert.equal(await check(cleanup),true);
 assert.equal(await check({...cleanup,draft_id:SECOND}),false);
 assert.equal(await check({...cleanup,cleanup_fence:SECOND}),false);
 assert.equal(await check({...cleanup,project_binding:"other"}),false);
 assert.equal(await check(cleanup,"isolated-b"),false);
 await db.exec("reset role; update hoopcheck_reel_submission_private.config set publication_enabled=true");
 await as(OWNER,"service_role");assert.equal(await check(cleanup),false);
 await db.exec("reset role; update hoopcheck_reel_submission_private.config set publication_enabled=false");
 await as(OWNER,"service_role");
 const cancelled=stage==="issued"?{upload:"cancelled",asset:"not_created",moderation:"not_submitted"}:
  {upload:"asset_created",asset:"absent_confirmed",moderation:"terminal_retained_by_mux",moderation_status:"completed"};
 assert.equal(await finish(cleanup,{...cancelled,asset:"unknown"}),false);
 if(stage==="moderated"){
  assert.equal(await finish(cleanup,{...cancelled,moderation:"deleted"}),false);
  assert.equal(await finish(cleanup,{...cancelled,moderation_status:"processing"}),false);
  await assert.rejects(advance(lease.fence,"moderation_submitted","human_review"),deny);
 }
 assert.equal(await finish(cleanup,{...cancelled,zero_jobs:true}),false);
 assert.equal(await finish(cleanup,cancelled),true);
 assert.equal(await finish(cleanup,cancelled),true);
 assert.equal(await finish(cleanup,{...cancelled,upload:"timed_out"}),false);
 assert.equal(await check(cleanup),false);assert.equal(await take(),null);
 await assert.rejects(db.query("select * from hoopcheck_reel_submission_private.direct_mux_withdrawals"),deny);
 assert.equal(await count(),1,"intake count unaffected by claim");
 assert.deepEqual((await db.query("select lifetime_used from hoopcheck_reel_submission_private.config")).rows,[{lifetime_used:1}]);
 assert.equal((await db.query("select count(*)::int c from hoopcheck_reel_submission_private.requests")).rows[0].c,0,"never route through legacy Feed intake");
 } finally {await db.close();}
});
