import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const {PGlite}=await import(process.env.HOOPCHECK_DISPOSABLE_PGLITE_MODULE??"@electric-sql/pglite");
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
const request="11111111-1111-4111-8111-111111111111",owner="22222222-2222-4222-8222-222222222222",fence="33333333-3333-4333-8333-333333333333",post="44444444-4444-4444-8444-444444444444",other="55555555-5555-4555-8555-555555555555",otherPost="66666666-6666-4666-8666-666666666666",policy="hoopcheck-deletion-v1-owner-approved";
test("exact protected Step8 claim, actual synthetic erase and one canonical checkpoint; no onward effects",async()=>{
 const db=new PGlite(),exec=s=>db.exec(s),query=async(s,args=[]) => (await db.query(s,args)).rows,one=async(s,a=[]) => (await query(s,a))[0]?.r;
 const run=(mode="erase",o=owner,f=fence)=>one("select public."+ (mode==="erase"?"erase_isolated_approved_restricted_remaining_rows":"verify_isolated_approved_restricted_remaining_rows_absent")+"($1,$2,$3,$4) r",[request,o,f,policy]);
 const role=()=>exec("SET ROLE service_role;SET request.jwt.claim.role='service_role';SET request.jwt.claim.ref='oibsppyngtbfaitlxlvl';SET request.jwt.claim.iss='supabase'");
 const admin=()=>exec("RESET ROLE");
 try{
  await exec(`CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;
  CREATE SCHEMA auth;CREATE SCHEMA hoopcheck_deletion_private;CREATE SCHEMA hoopcheck_feed_media_cleanup;CREATE SCHEMA private;CREATE SCHEMA hoopcheck_reel_submission_private;CREATE SCHEMA hoopcheck_story_inspection;CREATE SCHEMA hoopcheck_chat_private;
  CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$SELECT jsonb_build_object('role',current_setting('request.jwt.claim.role',true),'ref',current_setting('request.jwt.claim.ref',true),'iss',current_setting('request.jwt.claim.iss',true))$$;
  GRANT USAGE ON SCHEMA auth TO service_role;CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,created_at timestamptz,email_confirmed_at timestamptz);
  CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid,status text,scheduled_for timestamptz,updated_at timestamptz,completed_at timestamptz);
  CREATE TABLE hoopcheck_deletion_private.frozen_accounts(request_id uuid,owner_id uuid);
  CREATE TABLE hoopcheck_deletion_private.owner_residual_approvals(request_id uuid,policy_version text,owner_residuals_cleared bool,dependency_review_cleared bool,related_writes_frozen bool,legal_hold_cleared bool);
  CREATE TABLE public.feed_posts(id uuid PRIMARY KEY,author_id uuid NOT NULL,post_kind text,shared_post_id uuid REFERENCES public.feed_posts(id) ON DELETE CASCADE,image_url text,video_url text,image_urls jsonb);
  CREATE TABLE public.fan_feed_posts(id uuid PRIMARY KEY,author_id uuid NOT NULL);
  CREATE TABLE public.player_contact_requests(id uuid PRIMARY KEY,requester_id uuid NOT NULL,player_id uuid NOT NULL);
  CREATE TABLE public.player_contact_messages(id uuid PRIMARY KEY,request_id uuid REFERENCES public.player_contact_requests(id) ON DELETE CASCADE,sender_id uuid NOT NULL);
  ALTER TABLE public.feed_posts ENABLE ROW LEVEL SECURITY;ALTER TABLE public.fan_feed_posts ENABLE ROW LEVEL SECURITY;
  ALTER TABLE public.player_contact_requests ENABLE ROW LEVEL SECURITY;ALTER TABLE public.player_contact_messages ENABLE ROW LEVEL SECURITY;
  `);
  for(const table of ["owner_residual_receipts","shared_group_receipts","feed_comment_receipts","export_cleanup_receipts","review_retention_receipts","private_rows_receipts"])
   await exec("CREATE TABLE hoopcheck_deletion_private."+table+"(request_id uuid,policy_version text);");
  for(const table of ["public.feed_post_archives","public.feed_post_checks","hoopcheck_reel_submission_private.requests","hoopcheck_reel_submission_private.approved_sources","public.feed_post_comments","private.story_reactions","private.story_checks","public.feed_poll_votes","public.feed_post_bookmarks"])
   await exec("CREATE TABLE "+table+"(post_id uuid REFERENCES public.feed_posts(id) ON DELETE CASCADE);");
  await exec("CREATE TABLE hoopcheck_story_inspection.publications(post_id uuid REFERENCES public.feed_posts(id) ON DELETE SET NULL);");
  for(const table of ["public.fan_feed_likes","public.fan_feed_comments","public.fan_feed_checks","public.fan_feed_archives"])
   await exec("CREATE TABLE "+table+"(post_id uuid REFERENCES public.fan_feed_posts(id) ON DELETE CASCADE);");
  await exec("CREATE TABLE hoopcheck_chat_private.read_markers(request_id uuid REFERENCES public.player_contact_requests(id) ON DELETE CASCADE);");
  // Model the exact fixture trigger inventory; the real hosted body/catalog
  // pins stay in the candidate. Only fixture fingerprints are substituted.
  await exec(`CREATE FUNCTION hoopcheck_feed_media_cleanup.references_of(row_data jsonb) RETURNS TABLE(reference text) LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$SELECT x FROM (VALUES(row_data->>'image_url'),(row_data->>'video_url')) t(x) WHERE x IS NOT NULL AND length(x)>0$$;
  CREATE FUNCTION hoopcheck_feed_media_cleanup.ordinary_owned_ref(p_ref text,p_owner uuid) RETURNS boolean LANGUAGE sql IMMUTABLE SECURITY INVOKER SET search_path='' AS $$SELECT false$$;
  REVOKE ALL ON FUNCTION hoopcheck_feed_media_cleanup.references_of(jsonb),hoopcheck_feed_media_cleanup.ordinary_owned_ref(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
  CREATE FUNCTION private.fixture_trigger() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$BEGIN IF TG_OP='DELETE' THEN IF current_setting('fixture.expiry_race',true)='on' THEN PERFORM pg_sleep(2.5); END IF; IF EXISTS(SELECT FROM hoopcheck_feed_media_cleanup.references_of(to_jsonb(OLD))) THEN RAISE EXCEPTION 'unexpected media capture'; END IF;RETURN OLD;END IF;RETURN NEW;END$$;
  CREATE TRIGGER fan_feed_media_guard_attachment BEFORE INSERT OR UPDATE ON public.fan_feed_posts FOR EACH ROW EXECUTE FUNCTION private.fixture_trigger();
  CREATE TRIGGER hc_guard_new_fan_feed_publication BEFORE INSERT ON public.fan_feed_posts FOR EACH ROW EXECUTE FUNCTION private.fixture_trigger();
  CREATE TRIGGER feed_media_capture_deleted AFTER DELETE ON public.feed_posts FOR EACH ROW EXECUTE FUNCTION private.fixture_trigger();
  CREATE TRIGGER feed_media_guard_attachment BEFORE INSERT OR UPDATE ON public.feed_posts FOR EACH ROW EXECUTE FUNCTION private.fixture_trigger();
  CREATE TRIGGER hc_guard_new_feed_publication BEFORE INSERT ON public.feed_posts FOR EACH ROW EXECUTE FUNCTION private.fixture_trigger();
  CREATE TRIGGER reviewed_story_video_write_guard BEFORE INSERT OR UPDATE ON public.feed_posts FOR EACH ROW EXECUTE FUNCTION private.fixture_trigger();
  CREATE TRIGGER hoopchat_delete_message_alert AFTER DELETE ON public.player_contact_messages FOR EACH ROW EXECUTE FUNCTION private.fixture_trigger();
  CREATE TRIGGER hoopchat_message_notification AFTER INSERT ON public.player_contact_messages FOR EACH ROW EXECUTE FUNCTION private.fixture_trigger();
  `);
  await exec(read("../supabase/candidates/appstore_deletion_worker_state.sql"));
  const source=read("../supabase/candidates/account_deletion_isolated_restricted_remaining_rows_review_only.sql");
  // Evaluate the exact catalog digest query in the disposable fixture.
  const start=source.indexOf(" WITH t AS("),end=source.indexOf("\n IF fk_n",start);
  const fingerprint=source.slice(start,end).replace("INTO fk_n,fk_hash,tr_n,tr_hash;",";");
  await exec("SET search_path=''");
  // Aliases differ by PG, so read digest via JSON wrapper with positional names.
  const fx=(await query("SELECT to_jsonb(x) AS r FROM ("+fingerprint.trim().replace(/;$/,"")+") x(a,b,c,d)"))[0].r;
  assert.equal(Number(fx.a),17);assert.equal(Number(fx.c),8);
  const fn=async(sig)=>one("select md5(prosrc) r from pg_proc where oid=to_regprocedure($1)",[sig]);
  const sql=source.replace("e4640adb26ca257c9895473b4d438a2a",fx.b).replace("dc2b504cb349157d61471c5b02f27550",fx.d)
   .replace("a2485e8c7b3652a5140b9f5a9906f2b5",await fn("hoopcheck_feed_media_cleanup.references_of(jsonb)"))
   .replace("d3f0f3144b4ea8a6b8e00c9d081d9583",await fn("hoopcheck_feed_media_cleanup.ordinary_owned_ref(text,uuid)"));
  await exec(sql.replace(/ROLLBACK;\s*$/,"COMMIT;"));
  await exec(read("../supabase/candidates/account_deletion_isolated_exact_step8_claim_review_only.sql").replace(/ROLLBACK;\s*$/,"COMMIT;"));
  await query("insert into auth.users values($1,'fixture@example.invalid',clock_timestamp(),clock_timestamp())",[owner]);
  await query("insert into public.account_deletion_requests values($1,$2,'processing',now(),now(),null)",[request,owner]);
  await query("insert into hoopcheck_deletion_private.worker_state(request_id,policy_version,fence,lease_until,next_step) values($1,$2,$3,clock_timestamp()+interval '5 minutes',8)",[request,policy,fence]);
  await query("update hoopcheck_deletion_private.worker_config set worker_enabled=true,policy_version=$1",[policy]);
  await query("insert into hoopcheck_deletion_private.frozen_accounts values($1,$2)",[request,owner]);
  await query("insert into hoopcheck_deletion_private.owner_residual_approvals values($1,$2,true,true,true,true)",[request,policy]);
  for(const table of ["owner_residual_receipts","shared_group_receipts","feed_comment_receipts","export_cleanup_receipts","review_retention_receipts","private_rows_receipts"])
   await query("insert into hoopcheck_deletion_private."+table+" values($1,$2)",[request,policy]);
  for(let i=1;i<=7;i++)await query("insert into hoopcheck_deletion_private.worker_receipts(request_id,step_number,receipt) values($1,$2,$3)",[request,i,i===7?"approved_storage_and_provider_media_absent":"fixture_prior"]);
  await query("insert into public.feed_posts(id,author_id,post_kind,image_urls) values($1,$2,'discussion','[]'),($3,$4,'discussion','[]')",[post,owner,otherPost,other]);
  await role();assert.equal(await run(),false);await assert.rejects(query("delete from public.feed_posts where id=$1",[post]),/permission denied/);
  await admin();await query("insert into hoopcheck_deletion_private.isolated_restricted_remaining_permit(request_id,owner_id,post_id,owner_email_sha256,owner_created_at,policy_version,expires_at) select $1,$2,$3,encode(sha256(convert_to(lower(email),'UTF8')),'hex'),created_at,$4,clock_timestamp()+interval '20 minutes' from auth.users where id=$2",[request,owner,post,policy]);
  const grant="77777777-7777-4777-8777-777777777777",runID="1234567",rev="a".repeat(40);
  const labels=["approved_full_deletion_scope","completion_contact_captured","full_account_write_freeze_verified","auth_sessions_absent_and_login_blocked","lawful_billing_retention_proof_verified","apple_revocations_verified","approved_storage_and_provider_media_absent"];
  for(let i=1;i<=7;i++)await query("update hoopcheck_deletion_private.worker_receipts set receipt=$1 where request_id=$2 and step_number=$3",[labels[i-1],request,i]);
  await query("insert into hoopcheck_deletion_private.isolated_exact_step8_grant(grant_id,request_id,owner_id,post_id,run_id,revision,expires_at) values($1,$2,$3,$4,$5,$6,clock_timestamp()+interval '9 minutes')",[grant,request,owner,post,runID,rev]);
  const claim=(g=grant,r=runID,v=rev)=>query("select * from public.claim_isolated_exact_step8($1,$2,$3)",[g,r,v]);
  const ready=(g=grant,r=runID,v=rev)=>one("select public.ready_isolated_exact_step8($1,$2,$3) r",[g,r,v]);
  await role();assert.equal(await ready(),true);assert.equal(await ready(other),false);assert.deepEqual(await claim(),[]); // Existing lease, never force expiry.
  await admin();await query("update hoopcheck_deletion_private.worker_state set lease_until=clock_timestamp()-interval '1 second',retry_after=clock_timestamp()+interval '1 minute' where request_id=$1",[request]);
  await role();assert.deepEqual(await claim(),[]); // Natural retry window still held.
  await admin();await query("update hoopcheck_deletion_private.worker_state set retry_after=clock_timestamp()-interval '1 second' where request_id=$1",[request]);
  await role();assert.deepEqual(await claim(other),[]);assert.deepEqual(await claim(grant,'1234568'),[]);assert.deepEqual(await claim(grant,runID,'b'.repeat(40)),[]);
  await exec("SET request.jwt.claim.ref='ucbdceaieyenljcwlhnj'");assert.deepEqual(await claim(),[]);await exec("SET request.jwt.claim.ref='oibsppyngtbfaitlxlvl'");
  await admin();await query("update hoopcheck_deletion_private.worker_receipts set receipt='wrong' where request_id=$1 and step_number=4",[request]);await role();assert.deepEqual(await claim(),[]);
  await admin();await query("update hoopcheck_deletion_private.worker_receipts set receipt=$1 where request_id=$2 and step_number=4",[labels[3],request]);await role();
  const rows=await claim();assert.equal(rows.length,1);const row=rows[0];assert.equal(row.request_id,request);assert.equal(row.owner_id,owner);assert.notEqual(row.fence,fence);assert.equal(row.completed.length,7);assert.deepEqual(await claim(),[]);assert.equal(await ready(),false);
  const cp=(f=row.fence)=>one("select public.checkpoint_isolated_exact_step8($1,$2,$3,$4,$5,$6) r",[grant,runID,rev,request,owner,f]);
  assert.equal(await cp(),false); // No restricted-row consumption yet.
  assert.equal(await run('erase',owner,row.fence),true);
  assert.equal(await cp(other),false);assert.equal(await cp(),true);assert.equal(await cp(),false);
  await admin();assert.deepEqual(await query("select id from public.feed_posts"),[{id:otherPost}]);assert.equal(await one("select next_step r from hoopcheck_deletion_private.worker_state where request_id=$1",[request]),9);
  assert.equal(await one("select count(*)::int r from hoopcheck_deletion_private.worker_receipts where request_id=$1",[request]),8);
  assert.equal(await one("select checkpointed_at is not null r from hoopcheck_deletion_private.isolated_exact_step8_grant"),true);
 }finally{await db.close();}
});
