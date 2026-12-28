import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const {PGlite}=await import(process.env.DM_PGLITE||"@electric-sql/pglite");
const db=new PGlite();
const job="11111111-1111-4111-8111-111111111111", owner="22222222-2222-4222-8222-222222222222", obj="33333333-3333-4333-8333-333333333333";
const path="story-quarantine/"+owner+"/"+job+".mp4";
try{
 await db.exec(`
 CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;CREATE SCHEMA storage;
 CREATE TABLE storage.buckets(id text primary key,public boolean);
 CREATE TABLE storage.objects(id uuid primary key,version text,name text,bucket_id text,archived_at timestamptz,is_delete_marker bool default false,is_versioned bool default false,metadata jsonb);
 ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
 CREATE TABLE public.hoop_story_video_jobs(id uuid primary key,owner_id uuid,state text,created_at timestamptz DEFAULT now(),object_path text,size_bytes bigint,content_type text,declared_duration_ms integer);
 INSERT INTO storage.buckets VALUES('hoopfeed-private-videos',false);
 INSERT INTO storage.objects VALUES('${obj}','v1','${path}','hoopfeed-private-videos',null,false,false,'{"size":42,"mimetype":"video/mp4"}');
 INSERT INTO public.hoop_story_video_jobs(id,owner_id,state,object_path,size_bytes,content_type,declared_duration_ms) VALUES('${job}','${owner}','awaiting_moderation','${path}',42,'video/mp4',1000);
 `);
 // Apply actual reviewed definition bytes, not mock claims, to disposable DB.
 for(const file of ["20261222120100_hoop_story_video_inspection.sql","20261222120200_hoop_story_video_transcode.sql"])
  await db.exec(await readFile(new URL("../../migrations/"+file,import.meta.url),"utf8"));

 // Reproduce only the observed credential-only install, including its hard hold.
 await db.exec(`CREATE TABLE hoopcheck_story_inspection.technical_budget_config (
 singleton boolean PRIMARY KEY CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 approved_month date,
 verified_at timestamptz,
 verified_until timestamptz,
 allowance_evidence_sha256 text CHECK(allowance_evidence_sha256 ~ '^[a-f0-9]{64}$'),
 -- App-specific conservative ceilings, NOT Supabase's actual plan quotas.
 -- Operator must set lower values within observed org-wide remaining headroom.
 max_monthly_egress_bytes bigint NOT NULL DEFAULT 0 CHECK(max_monthly_egress_bytes BETWEEN 0 AND 1000000000),
 max_lifetime_output_bytes bigint NOT NULL DEFAULT 0 CHECK(max_lifetime_output_bytes BETWEEN 0 AND 250000000),
 reserved_lifetime_output_bytes bigint NOT NULL DEFAULT 0 CHECK(reserved_lifetime_output_bytes BETWEEN 0 AND 250000000),
 CHECK (NOT enabled OR (approved_month IS NOT NULL AND verified_at IS NOT NULL AND verified_until IS NOT NULL
  AND verified_until>verified_at AND verified_until<=verified_at+interval '24 hours'
  AND allowance_evidence_sha256 IS NOT NULL AND max_monthly_egress_bytes>0 AND max_lifetime_output_bytes>0))
);
INSERT INTO hoopcheck_story_inspection.technical_budget_config(singleton) VALUES(true);
CREATE TABLE hoopcheck_story_inspection.technical_budget_months(
 month date PRIMARY KEY CHECK(EXTRACT(day FROM month)=1),
 reserved_egress_bytes bigint NOT NULL DEFAULT 0 CHECK(reserved_egress_bytes BETWEEN 0 AND 1000000000)
);
ALTER TABLE hoopcheck_story_inspection.technical_budget_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_story_inspection.technical_budget_months ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_story_inspection.technical_budget_config,hoopcheck_story_inspection.technical_budget_months FROM PUBLIC,anon,authenticated,service_role;

 ALTER TABLE hoopcheck_story_inspection.technical_budget_config ADD CONSTRAINT story_production_credential_only_hold CHECK (NOT enabled);
 UPDATE hoopcheck_story_inspection.config SET enabled=true;
 UPDATE hoopcheck_story_inspection.transcode_config SET enabled=true;`);
 const sql=await readFile(new URL("../story_production_technical_claim_route_review_only.sql",import.meta.url),"utf8");
 await db.exec(sql);
 const query=async(q)=>(await db.query(q)).rows;
 const claim=async stage=>{
  await db.exec("set role service_role; set request.jwt.claims='{\"role\":\"service_role\"}'");
  try{return (await query("select public.claim_story_video_"+stage+"_budgeted() as claim"))[0].claim;}
  finally{await db.exec("reset role; reset request.jwt.claims");}
 };
 for(const stage of ["inspection","transcode"])assert.equal((await claim(stage)).state,"disabled");
 assert.equal(Number((await query("select count(*) as n from hoopcheck_story_inspection.technical_budget_months"))[0].n),0);
 assert.equal(Number((await query("select inspection_attempts as n from public.hoop_story_video_jobs"))[0].n),0);
 assert.equal(Number((await query("select count(*) as n from hoopcheck_story_inspection.transcodes"))[0].n),0);
 assert.equal(Number((await query("select reserved_lifetime_output_bytes as n from hoopcheck_story_inspection.technical_budget_config"))[0].n),0);
 await db.exec("SET ROLE anon; SET request.jwt.claims='{\"role\":\"anon\"}'");
 try{await assert.rejects(query("SELECT public.claim_story_video_inspection_budgeted()"),/permission denied/);}finally{await db.exec("RESET ROLE; RESET request.jwt.claims");}
 await db.exec("SET ROLE service_role; SET request.jwt.claims='{\"role\":\"service_role\"}'");
 try{for(const stage of ["inspection","transcode"])await assert.rejects(query("SELECT public.claim_story_video_"+stage+"()"),/permission denied/);}finally{await db.exec("RESET ROLE; RESET request.jwt.claims");}
 await assert.rejects(db.exec("UPDATE hoopcheck_story_inspection.technical_budget_config SET enabled=true,approved_month=date_trunc('month',now() AT TIME ZONE 'UTC')::date,verified_at=now(),verified_until=now()+interval '1 hour',allowance_evidence_sha256=repeat('a',64),max_monthly_egress_bytes=1000000000,max_lifetime_output_bytes=250000000"),/story_production_credential_only_hold/);
 console.log("PASS: exact existing forced-dark budget tables; both budgeted claims disabled without reservations or leases; legacy claims and anon denied; enable remains forbidden.");
}finally{await db.close();}
