// Disposable single-session PGlite only. Production hashes remain unmodified
// in coordinator.sql. If local catalog differs, explicitly substitute local
// fixture fingerprints in memory only after verifying unmodified guard refusal.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const {PGlite}=await import(process.env.PGLITE_PATH||"@electric-sql/pglite");
const db=new PGlite(),id=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0"),post=id(1),owner=id(2),source=id(3),assetPath=id(4),reservation=id(5),sha="a".repeat(64),
 revision="3fc38748afead8bc22c8bb7a52f463b2563178ef",nonce="n".repeat(43),workflow="jacoriejay-afk/Hoopcheck/.github/workflows/fixture-free.yml@refs/heads/main",S="hoopcheck_reel_submission_private",C="hoopcheck_mux_free_private";
const q=async(sql,...args)=>(await db.query(sql,args)).rows,val=async(sql,...args)=>Object.values((await q(sql,...args))[0])[0];
const exec=s=>db.exec(s);
const sql=await readFile(new URL("./coordinator.sql",import.meta.url),"utf8");
const exactSource=async f=>readFile(new URL("../../../"+f,import.meta.url),"utf8");
const wantedTables={approved_sources:"69b35de2532fc682360e2651768ba154",config:"2a34c13f9536ee2eb5bd74a9164cc39b",owner_pilot_intake:"6536aa15d02fe738607283901ab97eaf",requests:"b32d367694bf68b1abc9f3ba91de2b88",work:"9cc09572859d86e969d8b5372ed1bcf1",creator_intake:"e050dcf504736f7ca1cba674d0299963"};
const wantedFns={"current_source(uuid)":["b7d1307e8aab0c954ada4c8d340ec554","a8724a992614856c28ad093f58833373"],"source(uuid,uuid)":["c665a1019ea208eea52ea632936a16a0","786ec34a26758eb0247313a54092360d"],"worker(text,uuid,uuid,text,text,text,text)":["9b797445d6f9ff9562fe2971b9f3f496","58d4955807210c0ef20d634861e6c230"]};
const tableDigest=`md5(jsonb_build_object('owner',pg_get_userbyid(c.relowner),'rls',c.relrowsecurity,'force_rls',c.relforcerowsecurity,'acl',c.relacl::text,'columns',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',a.attname,'type',format_type(a.atttypid,a.atttypmod),'notnull',a.attnotnull,'acl',a.attacl::text) ORDER BY a.attnum),'[]') FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attnum>0 AND NOT a.attisdropped),'constraints',(SELECT coalesce(jsonb_agg(jsonb_build_object('name',con.conname,'def',pg_get_constraintdef(con.oid)) ORDER BY con.conname),'[]') FROM pg_constraint con WHERE con.conrelid=c.oid))::text)`;
const identity={organization_id:"02ggfl",organization_name:"HoopCheck",environment_id:"82rt25",environment_name:"Production",environment_type:"production",permissions:["video:read","video:write","robots:read","robots:write"]};
const proof=n=>n.toString(16).padStart(64,"0");
const time=()=>val("SELECT "+C+".now_ms()");
async function plan(g=id(10),patch=""){
 await q(`UPDATE ${C}.plan SET enabled=true,generation=$1,environment_name='Production',permissions=$2::jsonb,source_revision=$3,evidence_sha256=$4,writer_fence_sha256=$4,provider_contract_sha256=$4,
 protected_workflow_ref=$5,protected_environment_id=12345,protected_host_reviewed=true,retention_reviewed=true,publication_current=true,plan_kind='free',payment_present=false,
 provider_caps_verified=true,complete_org_inventory=true,writers_exclusive_drained=true,directives_drained=true,observed_ms=${C}.now_ms(),expires_ms=${C}.now_ms()+250000,
 cycle_start_ms=${C}.now_ms()-86400000,cycle_end_ms=${C}.now_ms()+86400000,provider_assets=8,provider_robots_units=2001,provider_delivery_minutes=0 `+patch,g,JSON.stringify(identity.permissions),revision,sha,workflow);
}
async function approval(n,mode="upload",g=id(10),expect={}){
 const auth=id(n),ctx={};
 const prior=mode==="moderation"?(await q(`SELECT a.authorization_id,a.retirement_sha256 FROM ${C}.reservation r JOIN ${C}.approval a ON a.authorization_id=r.authorization_id WHERE r.reservation_id=$1`,reservation))[0]:null;
 await q(`INSERT INTO ${C}.approval(authorization_id,reservation_id,generation,mode,post_id,owner_id,source_id,source_sha256,revision,run_id,run_attempt,actor_id,reviewer_id,repository_id,environment_id,workflow_ref,approval_sha256,protected_review_sha256,plan_evidence_sha256,plan_writer_fence_sha256,plan_provider_contract_sha256,plan_observed_ms,plan_cycle_start_ms,prior_authorization_id,prior_retirement_sha256,nonce_sha256,not_before_ms,expires_ms,expected_phase,expected_fence,expected_upload_id,expected_asset_id,expected_playback_id,expected_job_id)
 SELECT $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,1,336123767,336123767,1398296057,12345,$11,$8,$8,p.evidence_sha256,p.writer_fence_sha256,p.provider_contract_sha256,p.observed_ms,p.cycle_start_ms,$12,$13,$8,${C}.now_ms(),${C}.now_ms()+240000,$14,$15,$16,$17,$18,$19 FROM ${C}.plan p WHERE singleton`,
 auth,reservation,g,mode,post,owner,source,sha,revision,String(1000+n),workflow,prior?.authorization_id??null,prior?.retirement_sha256??null,expect.phase??null,expect.fence??null,expect.upload??null,expect.asset??null,expect.playback??null,expect.job??null);
 await q(`UPDATE ${C}.approval a SET nonce_sha256=${C}.nonce_digest(a,$2) WHERE authorization_id=$1`,auth,nonce);
 return val(`SELECT ${C}.proof_pin(a,$2) FROM ${C}.approval a WHERE authorization_id=$1`,auth,id(500+n));
}
const call=(fn,ctx,...args)=>val("SELECT "+C+"."+fn+"($1::jsonb,$2"+args.map((_,i)=>",$"+(i+3)).join("")+")",JSON.stringify(ctx),nonce,...args);
const work=async(...args)=>val("SELECT "+S+".worker($1,$2,$3,$4,$5,$6,$7)",...args);
const ack=(f,a,b,v=null,e=null)=>work("advance",post,f,a,b,v,e);
try{
 await exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
 CREATE SCHEMA auth;CREATE SCHEMA storage;CREATE SCHEMA hoopcheck_security;CREATE SCHEMA hoopcheck_deletion_private;
 CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('fixture.uid',true),'')::uuid $$;
 CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('role',coalesce(current_setting('fixture.role',true),'')) $$;
 CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT auth.jwt()->>'role' $$;
 CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
 CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
 CREATE FUNCTION public.can_use_unified_hoopfeed() RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
 CREATE TABLE auth.users(id uuid PRIMARY KEY);
 CREATE TABLE public.profiles(id uuid PRIMARY KEY REFERENCES auth.users,account_type text,is_adult boolean,moderation_status text);
 CREATE TABLE public.feed_posts(id uuid PRIMARY KEY,author_id uuid REFERENCES public.profiles,body text,created_at timestamptz DEFAULT now(),video_url text,status text,expires_at timestamptz,shared_post_id uuid,post_kind text);
 CREATE TABLE storage.buckets(id text PRIMARY KEY,public boolean);
 CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text,version text,updated_at timestamptz,metadata jsonb,archived_at timestamptz,is_delete_marker boolean);
 CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
 CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
 CREATE TABLE public.membership_authorizations(user_id uuid,plan text,status text,access_status text,current_period_end timestamptz);
 INSERT INTO storage.buckets VALUES('hoopfeed-private-videos',false);
 `);
 await exec(await exactSource("hoopreels_user_submission_review_only.sql"));
 await exec(await exactSource("hoopreels_reviewed_media_worker_review_only.sql"));
 // Later exact catalog shape support for disconnected fixture only. The
 // production guard below pins actual metadata, not these local definitions.
 await exec(`ALTER TABLE ${S}.config ADD COLUMN review_enabled boolean NOT NULL DEFAULT false,ADD COLUMN publication_enabled boolean NOT NULL DEFAULT false,ADD COLUMN cleanup_enabled boolean NOT NULL DEFAULT false,ADD COLUMN auto_publish_enabled boolean NOT NULL DEFAULT false;
 ALTER TABLE ${S}.approved_sources ADD COLUMN machine_rights_verified boolean NOT NULL DEFAULT false;
 ALTER TABLE ${S}.requests ADD COLUMN cover_ms integer CHECK(cover_ms BETWEEN 0 AND 59999);
 CREATE TABLE ${S}.owner_pilot_intake(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),enabled boolean NOT NULL DEFAULT false,owner_id uuid REFERENCES auth.users(id) ON DELETE SET NULL,accepted_count integer NOT NULL DEFAULT 0 CHECK(accepted_count BETWEEN 0 AND 10),direct_draft_enabled boolean NOT NULL DEFAULT false);
 CREATE TABLE ${S}.creator_intake(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),enabled boolean NOT NULL DEFAULT false,intake_limit integer NOT NULL DEFAULT 0 CHECK(intake_limit BETWEEN 0 AND 10),accepted_count integer NOT NULL DEFAULT 0 CHECK(accepted_count BETWEEN 0 AND 10));
 ALTER TABLE ${S}.owner_pilot_intake ENABLE ROW LEVEL SECURITY;ALTER TABLE ${S}.creator_intake ENABLE ROW LEVEL SECURITY;
 REVOKE ALL ON ${S}.owner_pilot_intake,${S}.creator_intake FROM PUBLIC,anon,authenticated,service_role;`);
 const hashes={};for(const k of Object.keys(wantedTables))hashes[k]=await val("SELECT "+tableDigest+" FROM pg_class c WHERE c.oid=to_regclass($1)",S+"."+k);
 const fnhashes={};for(const k of Object.keys(wantedFns)){const x=(await q("SELECT md5(prosrc) b,md5(pg_get_functiondef(oid)) d,proconfig,proacl::text FROM pg_proc WHERE oid=to_regprocedure($1)",S+"."+k))[0];fnhashes[k]=[x.b,x.d];assert.deepEqual(fnhashes[k],wantedFns[k],"actual source function fingerprints "+k);}
 console.log("PASS exact actual production source/worker function body and definition hashes in disconnected app fixture");
 await exec("SET search_path to ''");for(const k of Object.keys(wantedTables)){hashes[k]=await val("SELECT "+tableDigest+" FROM pg_class c WHERE c.oid=to_regclass($1)",S+"."+k)}await exec("RESET search_path");
 let adapted=sql;const mismatched=Object.keys(hashes).filter(k=>hashes[k]!==wantedTables[k]);
 if(mismatched.length){
  await assert.rejects(()=>exec(sql),/Free Reel app catalog drift/);await exec("ROLLBACK");
  assert.equal(await val("SELECT to_regnamespace($1) IS NULL",C),true);
  for(const k of mismatched)adapted=adapted.replace(wantedTables[k],hashes[k]);
  console.log("PASS unmodified production catalog rejects disposable table drift; local-only substitutions: "+mismatched.join(", "));
 }
 await exec(adapted);assert.equal(await val("SELECT to_regnamespace($1) IS NULL",C),true);
 await exec(adapted.replace(/ROLLBACK;\s*$/,"COMMIT;"));assert.equal(await val("SELECT "+C+".catalog_ok()"),true);
 assert.equal(await val("SELECT enabled FROM "+C+".plan"),false);
 // no role other than postgres has schema, relation or function access.
 for(const role of ["anon","authenticated","service_role"]){
  assert.equal(await val("SELECT has_schema_privilege($1,$2,'USAGE')",role,C),false);
  assert.equal(await val("SELECT has_table_privilege($1,$2,'SELECT')",role,C+".approval"),false);
  assert.equal(await val("SELECT has_function_privilege($1,$2,'EXECUTE')",role,C+".open_authorization(jsonb,text)"),false);
 }
 console.log("PASS rollback, default dark and no anon/authenticated/service_role schema/table/function grants");
 await q("INSERT INTO auth.users VALUES($1)",owner);await q("INSERT INTO public.profiles VALUES($1,'player',true,'normal')",owner);await q("INSERT INTO public.membership_authorizations VALUES($1,'premium','active','active',now()+interval '1 day')",owner);
 const path=owner+"/"+assetPath+".mp4";
 await q("INSERT INTO public.feed_posts(id,author_id,video_url,status,post_kind) VALUES($1,$2,$3,'approved','post')",post,owner,"hoopfeed-private-videos/"+path);
 await q("INSERT INTO storage.objects VALUES($1,'hoopfeed-private-videos',$2,'version-1',now(),'{\"size\":69}',NULL,false)",source,path);
 await q(`INSERT INTO ${S}.requests(post_id,owner_id,source_id,source_reference,source_version,source_updated_at,source_bytes,consent_version) SELECT $1,$2,$3,'hoopfeed-private-videos/'||name,version,updated_at,69,'reel-processing-v1' FROM storage.objects WHERE id=$3`,post,owner,source);
 await q(`INSERT INTO ${S}.approved_sources VALUES($1,$2,true)`,post,sha);
 await q(`INSERT INTO ${S}.owner_pilot_intake VALUES(true,true,$1,1,false)`,owner);await exec("INSERT INTO "+S+".creator_intake DEFAULT VALUES");
 await exec(`UPDATE ${S}.config SET enabled=true,worker_enabled=true,review_enabled=true,publication_enabled=true,auto_publish_enabled=true,lifetime_budget=10,lifetime_used=0`);
 assert.equal(await val("SELECT "+S+".current_source($1)",post),true);await exec("SELECT set_config('fixture.role','service_role',false)");
 await plan();let ctx=await approval(20);
 // Exact protected receipt drift after approval must not be silently accepted.
 await exec("UPDATE "+C+".plan SET evidence_sha256='"+proof(77)+"'");
 assert.equal(await call("read_approval",ctx),null);assert.equal(await call("open_authorization",ctx),null);
 await q("UPDATE "+C+".plan SET evidence_sha256=$1",sha);
 // Changing one owner-pinned authorization field without minting a new nonce
 // cannot authorize opening even when the field still looks well formed.
 await q("UPDATE "+C+".approval SET approval_sha256=$2 WHERE authorization_id=$1",ctx.authorization_id,proof(88));
 assert.equal(await call("open_authorization",ctx),null);
 await q("UPDATE "+C+".approval SET approval_sha256=$2 WHERE authorization_id=$1",ctx.authorization_id,sha);

 assert.equal(await call("read_approval",{...ctx,actor_id:123}),null);assert.equal(await val("SELECT "+C+".open_authorization($1::jsonb,$2)",JSON.stringify(ctx),"x".repeat(43)),null);
 assert.equal(await call("open_authorization",{...ctx,run_attempt:2}),null);
 // One pre-call null claim can release only a reservation with no app work.
 await exec("BEGIN");assert.equal((await call("open_authorization",ctx)).phase,"reserved");assert.equal(await call("release_no_effect",ctx,"claim_returned_null"),true);assert.equal(await call("retire_authorization",ctx,proof(Number(ctx.run_id))),true);assert.equal(await call("open_authorization",ctx),null);await exec("ROLLBACK");
 assert.ok(await call("read_approval",ctx));assert.equal((await call("open_authorization",ctx)).phase,"reserved");assert.equal(await call("open_authorization",ctx),null);
 assert.equal(await call("retire_authorization",{...ctx,invocation_id:id(999)},proof(999)),false);assert.equal(await call("retire_authorization",{...ctx,authorization_id:id(999)},proof(999)),false);assert.equal(await call("retire_authorization",{...ctx,actor_id:123},proof(999)),false);assert.equal(await val("SELECT "+C+".retire_authorization($1::jsonb,$2,$3)",JSON.stringify(ctx),"x".repeat(43),proof(999)),false);assert.equal(await call("retire_authorization",ctx,null),false);
 assert.equal((await call("read_reservation",ctx)).phase,"reserved");
 const claimed=await work("claim",post,null,null,null,null,null),fence=claimed.fence;
 assert.equal(claimed.state,"claimed");assert.ok(await call("read_approval",ctx));assert.equal((await call("bind_claim",ctx,fence)).phase,"bound");
 assert.equal(await call("bind_claim",ctx,fence),null);
 assert.equal(await call("burn",ctx,fence,"create_upload",JSON.stringify(identity),sha,await time()),null); // app CAS missing
 assert.equal(await ack(fence,"claimed","creating",sha),true);
 assert.equal(await call("burn",ctx,fence,"create_upload",JSON.stringify({...identity,organization_id:"wrong"}),sha,await time()),null);
 assert.equal((await call("burn",ctx,fence,"create_upload",JSON.stringify(identity),proof(1),await time())).phase,"creating");
 assert.equal(await call("burn",ctx,fence,"create_upload",JSON.stringify(identity),sha,await time()),null);
 assert.equal(await call("release_no_effect",ctx,"claim_returned_null"),false);
 const upload="upload12345",asset="asset12345",playback="playback12345",job="robots12345";
 assert.equal((await call("record",ctx,fence,"upload_issued",upload,null,null,null,proof(2))).phase,"issued");assert.equal(await ack(fence,"creating","issued",upload),true);assert.equal(await ack(fence,"issued","transferring"),true);
 assert.equal((await call("burn",ctx,fence,"transfer_upload",JSON.stringify(identity),proof(3),await time())).phase,"transferring");
 // Leave unknown PUT held and retire; a fresh authorized continuation may
 // reconcile exact ready asset, never repeat the transfer.
 assert.equal(await call("retire_authorization",ctx,proof(Number(ctx.run_id))),true);
 const oldCtx=ctx,oldTerminal=proof(Number(ctx.run_id));
 assert.equal(await call("retire_authorization",oldCtx,oldTerminal),true);
 assert.equal(await call("retire_authorization",oldCtx,proof(999)),false);
 assert.equal(await call("record",oldCtx,fence,"transfer_confirmed",upload,null,null,null,proof(99)),null);
 assert.equal(await call("reconcile_accounting",oldCtx,fence,"transfer_confirmed",upload,null,null,null,proof(99),proof(999)),null);
 assert.equal(await call("reconcile_accounting",oldCtx,fence,"transfer_confirmed",upload,null,null,null,proof(99),null),null);
 // A genuine terminal transfer receipt can be accounted only once, without authorizing effects.
 await exec("BEGIN");
 assert.equal((await call("reconcile_accounting",oldCtx,fence,"transfer_confirmed",upload,null,null,null,proof(99),oldTerminal)).phase,"transferred");
 assert.equal(await call("reconcile_accounting",oldCtx,fence,"transfer_confirmed",upload,null,null,null,proof(99),oldTerminal),null);
 assert.equal(await call("burn",oldCtx,fence,"transfer_upload",JSON.stringify(identity),sha,await time()),null);
 await exec("ROLLBACK");
 let staleScope=await approval(24,"moderation",id(10),{phase:"transferring",fence,upload});assert.equal(await call("open_authorization",staleScope),null);
 await plan(id(11));let wrong=await approval(21,"moderation",id(11),{phase:"transferring",fence:id(999),upload});
 assert.equal(await call("open_authorization",wrong),null);
 ctx=await approval(22,"moderation",id(11),{phase:"transferring",fence,upload});
 assert.equal((await call("open_authorization",ctx)).phase,"transferring");assert.equal(await call("burn",ctx,fence,"transfer_upload",JSON.stringify(identity),sha,await time()),null);
 assert.equal(await call("reconcile_accounting",oldCtx,fence,"transfer_confirmed",upload,null,null,null,proof(99),oldTerminal),null);
 assert.equal(await call("retire_authorization",oldCtx,oldTerminal),true);
 assert.equal(await call("reconcile_accounting",ctx,fence,"reconcile_exact_ready_asset",upload,asset,playback,null,proof(99),oldTerminal),null);
 assert.equal((await call("record",ctx,fence,"reconcile_exact_ready_asset",upload,asset,playback,null,proof(4))).phase,"asset_confirmed");
 assert.equal(await ack(fence,"transferring","transferred"),true);assert.equal(await call("retire_authorization",ctx,proof(Number(ctx.run_id))),true);
 await plan(id(12));ctx=await approval(23,"moderation",id(12),{phase:"asset_confirmed",fence,upload,asset,playback});
 assert.equal((await call("open_authorization",ctx)).phase,"asset_confirmed");assert.equal(await ack(fence,"transferred","moderation_creating",asset,playback),true);
 await q("INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES($1)",owner);
 assert.equal(await call("burn",ctx,fence,"create_moderation",JSON.stringify(identity),sha,await time()),null);
 await q("DELETE FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=$1",owner);
 assert.equal((await call("burn",ctx,fence,"create_moderation",JSON.stringify(identity),proof(5),await time())).phase,"moderating");
 assert.equal(await call("burn",ctx,fence,"create_moderation",JSON.stringify(identity),sha,await time()),null);
 await exec("UPDATE "+C+".plan SET enabled=false"); // stale/withdrawn plan: accounting only
 assert.equal(await call("read_approval",ctx),null);
 // Plan-off is distinct from exact owner revocation.
 await exec("BEGIN");assert.equal((await call("record",ctx,fence,"job_acknowledged",upload,asset,playback,job,proof(6))).phase,"job_acknowledged");await exec("ROLLBACK");
 await q("UPDATE "+C+".approval SET state='revoked' WHERE authorization_id=$1",ctx.authorization_id);
 const term=proof(Number(ctx.run_id));
 assert.equal(await call("record",ctx,fence,"job_acknowledged",upload,asset,playback,job,proof(6)),null);
 assert.equal(await call("reconcile_accounting",ctx,fence,"job_acknowledged",upload,asset,playback,job,proof(6),term),null);
 assert.equal(await call("retire_authorization",{...ctx,invocation_id:id(999)},term),false);
 assert.equal(await call("retire_authorization",ctx,term),true);
 assert.equal(await call("retire_authorization",ctx,proof(999)),false);
 assert.equal(await call("burn",ctx,fence,"create_moderation",JSON.stringify(identity),proof(7),await time()),null);
 assert.equal(await call("reconcile_accounting",ctx,fence,"job_acknowledged",upload,asset,playback,job,proof(6),proof(999)),null);
 assert.equal((await call("reconcile_accounting",ctx,fence,"job_acknowledged",upload,asset,playback,job,proof(6),term)).phase,"job_acknowledged");
 assert.equal(await call("reconcile_accounting",ctx,fence,"job_acknowledged",upload,asset,playback,job,proof(6),term),null);
 console.log("PASS exact terminal idempotence, true revocation no active accounting/effects, terminal burn receipt one-use and successor holder exclusion");
 assert.equal(await call("release_no_effect",ctx,"claim_returned_null"),false);assert.equal(await call("retire_authorization",ctx,proof(Number(ctx.run_id))),true);
 assert.equal(await val("SELECT count(*)::int FROM "+C+".reservation"),1);
 assert.equal(await val("SELECT slot_held AND robots_units_held=1300 FROM "+C+".reservation"),true);
 assert.equal(await val("SELECT count(*)::int FROM "+C+".event"),6);
 console.log("PASS protected run/actor/nonce/scope, exact actual app claim/CAS/fence, one-use provider burns, lost PUT read-only adoption, fresh continuation, freeze and stale-plan holds, no ambiguous refund");
 console.log("PASS one combined reservation remains held across generations; actual concurrency/provider/evidence host remain untested");
}catch(e){console.error("FIXTURE ERROR",e?.message,e?.code,e?.actual,e?.expected);process.exitCode=1}finally{await db.close()}
