import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const subjects=readFileSync(new URL("../supabase/candidates/hoopreels_direct_subject_registry_review_only.sql",import.meta.url),"utf8");
const candidate=readFileSync(new URL("../supabase/candidates/hoopreels_private_draft_intake_review_only.sql",import.meta.url),"utf8");
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const OWNER="0f7beccd-4498-4ab8-830a-37ad1e4a2ad5", OTHER="aa7beccd-4498-4ab8-830a-37ad1e4a2ad5";
const DRAFT="1f7beccd-4498-4ab8-830a-37ad1e4a2ad5", SECOND="2f7beccd-4498-4ab8-830a-37ad1e4a2ad5", THIRD="3f7beccd-4498-4ab8-830a-37ad1e4a2ad5";
const OBJECT="4f7beccd-4498-4ab8-830a-37ad1e4a2ad5", BUCKET="hoopreels-private-drafts";
test("direct Reel subjects bind trusted current bytes and consent without counting or exposing a Feed row",async()=>{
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
 create table hoopcheck_reel_submission_private.config(singleton boolean primary key,enabled boolean);
 insert into hoopcheck_reel_submission_private.config values(true,true);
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
 assert.equal(await inspect(),id);assert.equal(await inspect({sha:"c".repeat(64)}),null);assert.equal(await inspect({audio:false}),null);
 await assert.rejects(db.query("select * from hoopcheck_reel_submission_private.direct_subject_receipts"),deny);
 assert.equal(await count(),1,"receipt does not reconsume staged intake");
 await db.query("insert into hoopcheck_reel_submission_private.requests values($1,now(),$2)",[OWNER,id]);
 assert.deepEqual((await db.query("select source_kind,subject_id,source_id from hoopcheck_reel_submission_private.reel_subject_registry order by source_kind")).rows,
 [{source_kind:"direct_draft",subject_id:id,source_id:DRAFT},{source_kind:"feed_post",subject_id:id,source_id:id}],"typed lookup, legacy row unchanged even if IDs collide");
 await db.exec("update storage.objects set version='replacement'");
 await as(OWNER,"service_role");assert.equal(await inspect(),null,"replacement refused");
 await db.exec("reset role; update storage.objects set version='v1'; update public.membership_authorizations set status='expired'");
 await as(OWNER,"service_role");assert.equal(await inspect(),null,"lapsed membership");
 await db.exec("reset role; update public.membership_authorizations set status='active'");
 await as(OWNER);
 assert.equal((await db.query("select public.withdraw_my_direct_reel_draft($1) as r",[DRAFT])).rows[0].r,true);
 await as(OWNER,"service_role");assert.equal(await inspect(),null,"withdrawal refuses replay");
 } finally {await db.close();}
});
