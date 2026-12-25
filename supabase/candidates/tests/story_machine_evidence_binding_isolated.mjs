// Disposable read-only diagnostic fixture. Metadata rows only, no upload,
// provider, actual media, real classification, approval or publication.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const {PGlite}=await import(process.env.DM_PGLITE||'@electric-sql/pglite');
const db=new PGlite();
const job='11111111-1111-4111-8111-111111111111',owner='22222222-2222-4222-8222-222222222222',fence='33333333-3333-4333-8333-333333333333',scan='44444444-4444-4444-8444-444444444444',src='55555555-5555-4555-8555-555555555555',vid='66666666-6666-4666-8666-666666666666',thumb='77777777-7777-4777-8777-777777777777';
const sh='a'.repeat(64),vh='b'.repeat(64),th='c'.repeat(64),eh='d'.repeat(64);
const path='story-processed/'+owner+'/'+job+'/'+fence+'/';
try{
 await db.exec(`
 CREATE SCHEMA hoopcheck_story_inspection; CREATE SCHEMA storage;
 CREATE TABLE storage.buckets(id text primary key,public boolean);
 CREATE TABLE storage.objects(id uuid primary key,version text,name text,bucket_id text,archived_at timestamptz,is_delete_marker bool default false,is_versioned bool default false,metadata jsonb);
 CREATE TABLE public.hoop_story_video_jobs(id uuid primary key,owner_id uuid,state text,inspection_state text,inspected_object uuid,inspected_version text,inspected_sha256 text,inspected_audio bool,object_path text,size_bytes bigint,content_type text);
 CREATE TABLE hoopcheck_story_inspection.transcodes(job_id uuid primary key,state text,fence uuid,source_digest text,video_id uuid,video_version text,video_sha256 text,thumbnail_id uuid,thumbnail_version text,thumbnail_sha256 text);
 CREATE TABLE hoopcheck_story_inspection.machine_scans(job_id uuid primary key,scan_id uuid,decision text,evidence_sha256 text,claimed_at timestamptz,expires_at timestamptz,finished_at timestamptz,transcode_fence uuid,source_id uuid,source_version text,source_sha256 text,video_id uuid,video_version text,video_sha256 text,thumbnail_id uuid,thumbnail_version text,thumbnail_sha256 text,audio bool);
 CREATE TABLE hoopcheck_story_inspection.machine_config(singleton bool,enabled bool);
 CREATE TABLE hoopcheck_story_inspection.review_config(singleton bool,enabled bool);
 CREATE TABLE hoopcheck_story_inspection.publication_config(singleton bool,enabled bool);
 CREATE TABLE hoopcheck_story_inspection.reviews(job_id uuid,revoked_at timestamptz,visual_decision text,audio_decision text);
 INSERT INTO storage.buckets VALUES('hoopfeed-private-videos',false);
 INSERT INTO storage.objects VALUES('${src}','s1','source.mp4','hoopfeed-private-videos',null,false,false,'{"size":42,"mimetype":"video/mp4"}'),('${vid}','v1','${path}video.mp4','hoopfeed-private-videos',null,false,false,'{"mimetype":"video/mp4"}'),('${thumb}','t1','${path}thumbnail.jpg','hoopfeed-private-videos',null,false,false,'{"mimetype":"image/jpeg"}');
 INSERT INTO public.hoop_story_video_jobs VALUES('${job}','${owner}','awaiting_moderation','verified','${src}','s1','${sh}',true,'source.mp4',42,'video/mp4');
 INSERT INTO hoopcheck_story_inspection.transcodes VALUES('${job}','ready','${fence}','${sh}','${vid}','v1','${vh}','${thumb}','t1','${th}');
 INSERT INTO hoopcheck_story_inspection.machine_scans VALUES('${job}','${scan}','clean_candidate','${eh}',now()-interval '1 minute',now()+interval '4 minutes',now(),'${fence}','${src}','s1','${sh}','${vid}','v1','${vh}','${thumb}','t1','${th}',true);
 INSERT INTO hoopcheck_story_inspection.machine_config VALUES(true,true); INSERT INTO hoopcheck_story_inspection.review_config VALUES(true,true); INSERT INTO hoopcheck_story_inspection.publication_config VALUES(true,true);
 `);
 // Use the actual committed source_current and output_current functions
 // verbatim, not a pointer or mock boolean for immutable Storage checks.
 for(const [file,name] of [['20261222120200_hoop_story_video_transcode.sql','source_current'],['20261222120300_hoop_story_video_review_lifecycle.sql','output_current']]){
  const s=await readFile(new URL('../../migrations/'+file,import.meta.url),'utf8');
  const start=s.indexOf('CREATE FUNCTION hoopcheck_story_inspection.'+name+'(');
  const end=s.indexOf('$f$;',start)+4;
  assert.ok(start>=0&&end>start);
  await db.exec(s.slice(start,end));
 }
 const query=await readFile(new URL('../story_machine_evidence_binding_review_only.sql',import.meta.url),'utf8');
 const state=async id=>(await db.query(query,[id])).rows[0].state;
 assert.equal(await state(job),'held_provider_evidence_not_authenticated');
 assert.equal(await state(scan),'held_missing_candidate');
 for(const [mutate,restore] of [
  ["UPDATE storage.objects SET version='drift' WHERE id='"+src+"'","UPDATE storage.objects SET version='s1' WHERE id='"+src+"'"],
  ["UPDATE storage.objects SET version='drift' WHERE id='"+vid+"'","UPDATE storage.objects SET version='v1' WHERE id='"+vid+"'"],
  ["UPDATE storage.objects SET archived_at=now() WHERE id='"+thumb+"'","UPDATE storage.objects SET archived_at=null WHERE id='"+thumb+"'"],
  ["UPDATE hoopcheck_story_inspection.machine_scans SET transcode_fence='"+scan+"'","UPDATE hoopcheck_story_inspection.machine_scans SET transcode_fence='"+fence+"'"],
  ["UPDATE hoopcheck_story_inspection.machine_scans SET evidence_sha256=null","UPDATE hoopcheck_story_inspection.machine_scans SET evidence_sha256='"+eh+"'"],
  ["UPDATE hoopcheck_story_inspection.machine_scans SET finished_at=expires_at+interval '1 second'","UPDATE hoopcheck_story_inspection.machine_scans SET finished_at=now()"],
  ["UPDATE hoopcheck_story_inspection.machine_scans SET decision='held'","UPDATE hoopcheck_story_inspection.machine_scans SET decision='clean_candidate'"]
 ]){
  await db.exec(mutate);assert.equal(await state(job),'held_candidate_unconfirmed');await db.exec(restore);
 }
 await db.exec("UPDATE hoopcheck_story_inspection.publication_config SET enabled=false");assert.equal(await state(job),'held_config');
 await db.exec("UPDATE hoopcheck_story_inspection.publication_config SET enabled=true");
 await db.exec("INSERT INTO hoopcheck_story_inspection.reviews VALUES('"+job+"',now(),'approved','approved')");assert.equal(await state(job),'held_review_denied');
 await db.exec("UPDATE hoopcheck_story_inspection.reviews SET revoked_at=null,visual_decision='rejected'");assert.equal(await state(job),'held_review_denied');
 await db.exec("DELETE FROM hoopcheck_story_inspection.reviews");
 assert.equal(await state(job),'held_provider_evidence_not_authenticated');
 console.log('PASS: exact current candidate always held for unauthenticated provider evidence; missing, source/video/thumbnail drift, fence/hash/finish drift, held decision, config-off, rejected/revoked review fail closed. No approval or media processing.');
}finally{await db.close();}
