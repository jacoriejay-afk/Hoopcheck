import {PGlite} from '@electric-sql/pglite';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const db=new PGlite();
const s='hoopcheck_reel_submission_private';
const id=(n)=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
const q=(x)=>db.exec(x);
await q(`
create schema auth; create schema hoopcheck_security; create schema hoopcheck_deletion_private; create schema ${s};
create role authenticated;
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{"role":"authenticated"}'::jsonb $$;
create function public.confirm_active_account_session() returns boolean language sql stable as $$ select current_setting('app.session',true)='yes' $$;
create function hoopcheck_security.mfa_satisfied() returns boolean language sql stable as $$ select current_setting('app.mfa',true)='yes' $$;
create function public.can_use_unified_hoopfeed() returns boolean language sql stable as $$ select current_setting('app.paid',true)='yes' $$;
create table public.profiles(id uuid, account_type text, is_adult boolean, moderation_status text);
create table public.account_deletion_requests(user_id uuid,status text);
create table hoopcheck_deletion_private.frozen_accounts(owner_id uuid);
create table public.feed_posts(id uuid, author_id uuid, body text, created_at timestamptz default now());
create table ${s}.config(singleton boolean, enabled boolean, publication_enabled boolean);
create table ${s}.owner_pilot_intake(singleton boolean, enabled boolean, owner_id uuid, accepted_count integer);
create table ${s}.requests(post_id uuid, owner_id uuid, state text, created_at timestamptz, withdrawn_at timestamptz);
create table ${s}.work(post_id uuid, owner_id uuid, state text, fence uuid, approved_sha256 text, asset_id text, playback_id text, moderation_id text);
create table ${s}.reviews(post_id uuid, decision text, source_sha256 text, reviewer_id uuid, fence uuid, asset_id text, playback_id text, moderation_id text, revoked_at timestamptz);
create function ${s}.source(p_owner uuid,p_post uuid) returns setof integer language sql as $$ select 1 $$;
create function ${s}.current_source(uuid) returns boolean language sql as $$ select true $$;
create function ${s}.reviewable(uuid) returns boolean language sql as $$ select true $$;
insert into public.profiles values ('${id(1)}','player',true,'normal'),('${id(2)}','player',true,'normal');
insert into ${s}.config values (true,true,true);
insert into ${s}.owner_pilot_intake values (true,true,'${id(1)}',0);
insert into public.feed_posts (id,author_id,body) values
 ('${id(11)}','${id(1)}','owner new'),('${id(12)}','${id(1)}','owner pending'),
 ('${id(21)}','${id(2)}','other new'),('${id(22)}','${id(2)}','other existing');
insert into ${s}.requests (post_id,owner_id,state) values
 ('${id(12)}','${id(1)}','pending_review'),('${id(22)}','${id(2)}','withdrawn');
`);
await q(await readFile(new URL('./before.sql',import.meta.url),'utf8'));
await q("CREATE OR REPLACE FUNCTION hoopcheck_reel_submission_private.list_with_progress()\n RETURNS jsonb\n LANGUAGE plpgsql\n SECURITY DEFINER\n SET search_path TO ''\nAS $function$\nDECLARE base jsonb; result jsonb;\nBEGIN\n base:=hoopcheck_reel_submission_private.execute('list',NULL,false);\n SELECT coalesce(jsonb_agg(entry.value || jsonb_build_object('progress',\n  CASE\n   WHEN entry.value->>'state'='eligible' THEN 'eligible'\n   WHEN entry.value->>'state'='withdrawn' THEN 'withdrawn'\n   WHEN d.revoked_at IS NOT NULL THEN 'revoked'\n   WHEN d.decision='rejected' OR w.state='flagged' THEN 'rejected'\n   WHEN w.post_id IS NULL THEN 'awaiting_review'\n   WHEN NOT hoopcheck_reel_submission_private.current_source(w.post_id) THEN 'unavailable'\n   WHEN d.decision='approved' AND hoopcheck_reel_submission_private.reviewable(w.post_id)\n     AND d.reviewer_id IS NOT NULL AND d.fence=w.fence AND d.source_sha256=w.approved_sha256\n     AND d.asset_id=w.asset_id AND d.playback_id=w.playback_id AND d.moderation_id=w.moderation_id\n    THEN CASE WHEN EXISTS(SELECT FROM hoopcheck_reel_submission_private.config WHERE singleton AND publication_enabled AND enabled)\n     THEN 'publication_eligible' ELSE 'approved_held' END\n   WHEN d.decision='approved' THEN 'unavailable'\n   WHEN w.state='human_review' THEN 'human_review'\n   WHEN w.state IN ('moderation_creating','moderation_submitted') THEN 'moderating'\n   ELSE 'processing'\n  END) ORDER BY entry.ordinality),'[]'::jsonb) INTO result\n FROM jsonb_array_elements(base) WITH ORDINALITY AS entry(value,ordinality)\n LEFT JOIN hoopcheck_reel_submission_private.work w ON w.post_id=(entry.value->>'post_id')::uuid AND w.owner_id=auth.uid()\n LEFT JOIN hoopcheck_reel_submission_private.reviews d ON d.post_id=w.post_id;\n RETURN result;\nEND $function$\n;\nCREATE OR REPLACE FUNCTION public.reel_submission_execute(p_action text, p_post uuid DEFAULT NULL::uuid, p_consent boolean DEFAULT false)\n RETURNS jsonb\n LANGUAGE sql\n SET search_path TO ''\nAS $function$\n SELECT CASE WHEN p_action='list' AND p_post IS NULL AND p_consent IS NOT TRUE\n  THEN hoopcheck_reel_submission_private.list_with_progress()\n  ELSE hoopcheck_reel_submission_private.execute(p_action,p_post,p_consent) END\n$function$\n;\nCREATE OR REPLACE FUNCTION hoopcheck_reel_submission_private.enforce_owner_pilot_intake()\n RETURNS trigger\n LANGUAGE plpgsql\n SET search_path TO ''\nAS $function$\nBEGIN\n UPDATE hoopcheck_reel_submission_private.owner_pilot_intake\n SET accepted_count=accepted_count+1\n WHERE singleton AND enabled AND owner_id=NEW.owner_id AND accepted_count<10;\n IF NOT FOUND THEN RAISE EXCEPTION 'Reel pilot intake unavailable' USING ERRCODE='42501'; END IF;\n RETURN NEW;\nEND $function$\n;");
await q(`create trigger reel_owner_pilot_intake after insert on ${s}.requests for each row execute function ${s}.enforce_owner_pilot_intake(); grant usage on schema ${s} to authenticated; grant execute on function public.reel_submission_execute(text,uuid,boolean), ${s}.execute(text,uuid,boolean), ${s}.list_with_progress() to authenticated;`);
const actor=(a,more='')=>q(`reset role; set app.uid='${id(a)}';set app.session='yes';set app.mfa='yes';set app.paid='yes'; set role authenticated; ${more}`);
const rpc=async(action,post=null)=> (await db.query('select public.reel_submission_execute($1,$2,false) as result',[action,post])).rows[0].result;
const map=(rows)=>Object.fromEntries(rows.map(r=>[r.post_id,r.progress||r.state]));
await actor(2);
assert.equal(map(await rpc('get',id(21)))[id(21)],'eligible');
assert.equal(map(await rpc('list'))[id(21)],'eligible');
await q('reset role');
await q(await readFile(new URL('./patch.sql',import.meta.url),'utf8'));
await actor(2);
assert.deepEqual(map(await rpc('get',id(21))),{});
assert.deepEqual(map(await rpc('list')),{[id(22)]:'withdrawn'});
assert.deepEqual(map(await rpc('get',id(12))),{});
await actor(1);
assert.deepEqual(map(await rpc('list')),{[id(11)]:'eligible',[id(12)]:'awaiting_review'});
assert.deepEqual(map(await rpc('get',id(11))),{[id(11)]:'eligible'});
for(const condition of ["accepted_count=10","accepted_count=0, enabled=false","enabled=true, owner_id=null"]){
 await q(`reset role;update ${s}.owner_pilot_intake set ${condition}`);
 await actor(1);
 assert.deepEqual(map(await rpc('list')),{[id(12)]:'awaiting_review'});
 assert.deepEqual(map(await rpc('get',id(11))),{});
}
assert.deepEqual(map(await rpc('get',id(12))),{[id(12)]:'pending_review'});
await actor(1,"set app.mfa='no';");
await assert.rejects(rpc('list'),e=>e.code==='42501');
await actor(1,"set app.session='no';");
await assert.rejects(rpc('list'),e=>e.code==='42501');
await q('reset role');
await assert.rejects(q(await readFile(new URL('./patch.sql',import.meta.url),'utf8')), /baseline drift/);
console.log('PASS: deployed non-owner mismatch reproduced; exact signed list/get, owner history/eligibility, cross-owner, cap/disabled/unassigned, MFA/session, and drift coverage');
await db.close();
