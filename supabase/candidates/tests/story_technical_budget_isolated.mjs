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
 const sql=await readFile(new URL("../story_technical_budget_review_only.sql",import.meta.url),"utf8");
 await db.exec(sql);
 const query=async(q)=>(await db.query(q)).rows;
 const claim=async stage=>{
  await db.exec("set role service_role; set request.jwt.claims='{\"role\":\"service_role\"}'");
  try{return (await query("select public.claim_story_video_"+stage+"_budgeted() as claim"))[0].claim;}
  finally{await db.exec("reset role; reset request.jwt.claims");}
 };
 const month=async()=>Number((await query("select coalesce(sum(reserved_egress_bytes),0) as n from hoopcheck_story_inspection.technical_budget_months"))[0].n);
 const retained=async()=>Number((await query("select reserved_lifetime_output_bytes as n from hoopcheck_story_inspection.technical_budget_config"))[0].n);
 const attempts=async()=>Number((await query("select inspection_attempts as n from public.hoop_story_video_jobs"))[0].n);
 const approve=async(egress,output)=>db.exec("UPDATE hoopcheck_story_inspection.technical_budget_config SET enabled=true,approved_month=date_trunc('month',now() AT TIME ZONE 'UTC')::date,verified_at=now(),verified_until=now()+interval '1 hour',allowance_evidence_sha256=repeat('a',64),max_monthly_egress_bytes="+egress+",max_lifetime_output_bytes="+output);
 await db.exec("UPDATE hoopcheck_story_inspection.config SET enabled=true;UPDATE hoopcheck_story_inspection.transcode_config SET enabled=true");
 assert.equal((await claim("inspection")).state,"disabled");assert.equal(await attempts(),0);assert.equal(await month(),0);
 await db.exec("SET ROLE anon;SET request.jwt.claims='{\"role\":\"anon\"}'");
 try{await assert.rejects(query("SELECT public.claim_story_video_inspection_budgeted()"),/permission denied/);}finally{await db.exec("RESET ROLE;RESET request.jwt.claims");}
 await db.exec("SET ROLE service_role;SET request.jwt.claims='{\"role\":\"service_role\"}'");
 try{await assert.rejects(query("SELECT public.claim_story_video_inspection()"),/permission denied/);}finally{await db.exec("RESET ROLE;RESET request.jwt.claims");}
 // Insufficient headroom must not burn the original inspection fence.
 await approve(52428799,53477376);assert.equal((await claim("inspection")).state,"disabled");assert.equal(await attempts(),0);
 await approve(200000000,53477376);const first=await claim("inspection");assert.equal(first.state,"leased");assert.equal(await attempts(),1);assert.equal(await month(),52428800);
 assert.equal((await claim("inspection")).state,"idle");assert.equal(await month(),52428800);
 // Actual inspection finish already requires exact fence/current source.
 await db.exec("SET request.jwt.claims='{\"role\":\"service_role\"}'");
 const done=(await db.query("SELECT public.finish_story_video_inspection($1::uuid,$2::uuid,$3::jsonb) as ok",[job,first.fence,JSON.stringify({state:"verified",sha256:"a".repeat(64),duration_ms:1000,width:160,height:90,audio:false})])).rows[0].ok;
 await db.exec("RESET request.jwt.claims");assert.equal(done,true);
 const t=await claim("transcode");assert.equal(t.state,"leased");assert.equal(await month(),52428800+105906176);assert.equal(await retained(),53477376);
 // Lost/retry attempt remains charged to the cap; no second output budget.
 await db.exec("UPDATE hoopcheck_story_inspection.transcodes SET lease_until=now()-interval '1 minute'");
 await approve(400000000,53477376);assert.equal((await claim("transcode")).state,"disabled");assert.equal(await retained(),53477376);
 assert.equal(Number((await query("select attempts from hoopcheck_story_inspection.transcodes"))[0].attempts),1);
 await db.exec("UPDATE hoopcheck_story_inspection.technical_budget_config SET verified_at=now()-interval '2 hours',verified_until=now()-interval '1 hour'");
 assert.equal((await claim("transcode")).state,"disabled");
 await approve(400000000,105000000);await db.exec("UPDATE hoopcheck_story_inspection.technical_budget_config SET verified_until=now()+interval '1 minute'");
 assert.equal((await claim("transcode")).state,"disabled");
 await approve(400000000,105000000);await db.exec("UPDATE hoopcheck_story_inspection.technical_budget_config SET approved_month=(approved_month-interval '1 month')::date");
 assert.equal((await claim("transcode")).state,"disabled");assert.equal(await retained(),53477376);
 console.log("PASS: actual exact claims gated by default-dark atomic budget; disabled/foreign/direct/budget-refused/idle/expired/month mismatch are no-lease/no-new-reservation; lost output consumes lifetime ceiling.");
}finally{await db.close();}
