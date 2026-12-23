\set ON_ERROR_STOP on
-- Disposable-fixture proof for the DM media cleanup bridge
-- (supabase/migrations/20261223130000_deletion_dm_media_cleanup_bridge.sql).
-- Mirrors appstore_deletion_reel_cleanup_bridge_isolated.sql: stub catalog
-- objects, the REAL worker-state candidate (claim/assert/checkpoint/complete)
-- and the REAL bridge migration. Proves: the bridge is lease- and step-bound
-- (step 7 only), the base completion gate refuses while step 7 is open, the
-- purge runs the provider exactly once and records the exact path receipt,
-- confirmation refuses while storage objects remain (the run holds), and
-- re-entry is idempotent. The fenced complete_account_deletion_worker from
-- 20261222100000 only adds further refusals on top of the base gate proven
-- here; nothing in this fixture enables the worker anywhere.
DO $$ BEGIN
 IF to_regnamespace('hoopcheck_deletion_private') IS NOT NULL OR to_regnamespace('hoop_dm_private') IS NOT NULL
 THEN RAISE EXCEPTION 'Disposable fixture required'; END IF;
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE SCHEMA hoop_dm_private;
CREATE SCHEMA storage;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claims',true)::jsonb $$;
CREATE FUNCTION public.fi(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid,status text,scheduled_for timestamptz,updated_at timestamptz,completed_at timestamptz);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(request_id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE hoop_dm_private.message_attachments(id uuid PRIMARY KEY,conversation_id uuid,sender_id uuid,storage_path text,rendition_path text);
CREATE TABLE storage.buckets(id text PRIMARY KEY,public boolean NOT NULL DEFAULT false);
CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text);
-- Faithful stub of the shipped provider (20261223120000, section 8): deletes
-- the owner's authored attachment rows and returns the exact paths.
CREATE FUNCTION hoop_dm_private.deletion_media_cleanup(p_owner uuid)
RETURNS SETOF text LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $f$
BEGIN
 IF auth.jwt() ->> 'role' IS DISTINCT FROM 'service_role' OR p_owner IS NULL THEN
  RAISE EXCEPTION 'Deletion DM media cleanup scope unavailable' USING ERRCODE = '42501'; END IF;
 RETURN QUERY
 WITH gone AS (
  DELETE FROM hoop_dm_private.message_attachments WHERE sender_id = p_owner
  RETURNING storage_path, rendition_path)
 SELECT g.storage_path FROM gone g
 UNION ALL
 SELECT g.rendition_path FROM gone g WHERE g.rendition_path IS NOT NULL;
END $f$;
REVOKE ALL ON FUNCTION hoop_dm_private.deletion_media_cleanup(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoop_dm_private.deletion_media_cleanup(uuid) TO service_role;
\ir ../candidates/appstore_deletion_worker_state.sql
\ir ../migrations/20261223130000_deletion_dm_media_cleanup_bridge.sql

-- Seed one request and walk the real claim path to step 7 (steps 1-6
-- checkpointed), so every bridge call runs under a genuine fenced lease.
INSERT INTO public.account_deletion_requests VALUES(public.fi(1),public.fi(2),'pending',now()-interval '1 hour',now(),NULL);
INSERT INTO hoopcheck_deletion_private.worker_state(request_id,policy_version) VALUES(public.fi(1),'fixture-v1');
UPDATE hoopcheck_deletion_private.worker_config SET worker_enabled=true,policy_version='fixture-v1' WHERE singleton;
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(public.fi(1),public.fi(2));
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
SET ROLE service_role;
SELECT public.claim_account_deletion_worker() IS NOT NULL AS first_claim;
RESET ROLE;
INSERT INTO hoopcheck_deletion_private.worker_receipts(request_id,step_number,receipt)
 SELECT public.fi(1),n,'receipt_'||n FROM generate_series(1,6) n;
UPDATE hoopcheck_deletion_private.worker_state SET next_step=7,lease_until=now()-interval '1 minute' WHERE request_id=public.fi(1);
SET ROLE service_role;
SELECT (SELECT completed FROM public.claim_account_deletion_worker()) =
 (SELECT array_agg((hoopcheck_deletion_private.step_names())[n] ORDER BY n) FROM generate_series(1,6) n) AS claimed_at_step_7;
RESET ROLE;
-- Bridge calls run as service_role; worker tables are revoked from that role,
-- so call results are stashed in session settings and asserted as superuser.
SELECT set_config('fixture.fence',(SELECT fence::text FROM hoopcheck_deletion_private.worker_state WHERE request_id=public.fi(1)),false);

-- Owner fi(2) authored two attachments (one with a rendition): three exact
-- paths. A foreign owner's object sits in the same bucket and must survive.
INSERT INTO hoop_dm_private.message_attachments VALUES
 (public.fi(21),public.fi(10),public.fi(2),public.fi(10)||'/'||public.fi(2)||'/'||public.fi(11)||'/photo.jpg',public.fi(10)||'/'||public.fi(2)||'/'||public.fi(11)||'/photo-2048.jpg'),
 (public.fi(22),public.fi(10),public.fi(2),public.fi(10)||'/'||public.fi(2)||'/'||public.fi(12)||'/voice.m4a',NULL),
 (public.fi(23),public.fi(10),public.fi(9),public.fi(10)||'/'||public.fi(9)||'/'||public.fi(14)||'/other.jpg',NULL);
INSERT INTO storage.buckets VALUES('hoop-dm-media',false);
INSERT INTO storage.objects VALUES
 (public.fi(31),'hoop-dm-media',public.fi(10)||'/'||public.fi(2)||'/'||public.fi(11)||'/photo.jpg'),
 (public.fi(32),'hoop-dm-media',public.fi(10)||'/'||public.fi(2)||'/'||public.fi(11)||'/photo-2048.jpg'),
 (public.fi(33),'hoop-dm-media',public.fi(10)||'/'||public.fi(2)||'/'||public.fi(12)||'/voice.m4a'),
 (public.fi(34),'hoop-dm-media',public.fi(10)||'/'||public.fi(9)||'/'||public.fi(14)||'/other.jpg');

SET ROLE service_role;
DO $$ DECLARE live_fence uuid:=current_setting('fixture.fence')::uuid; result jsonb;
BEGIN
 IF has_function_privilege('authenticated','public.deletion_dm_media_cleanup_bridge(uuid,uuid,uuid,text,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Authenticated callers may not access DM media cleanup'; END IF;
 -- Wrong fence: refused.
 BEGIN
  PERFORM public.deletion_dm_media_cleanup_bridge(public.fi(1),public.fi(2),public.fi(5),'fixture-v1','list');
  RAISE EXCEPTION 'Wrong fence accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- Wrong policy: refused.
 BEGIN
  PERFORM public.deletion_dm_media_cleanup_bridge(public.fi(1),public.fi(2),live_fence,'other-policy','list');
  RAISE EXCEPTION 'Wrong policy accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- List: exactly the owner's three authored paths, never the foreign one.
 result:=public.deletion_dm_media_cleanup_bridge(public.fi(1),public.fi(2),live_fence,'fixture-v1','list');
 PERFORM set_config('fixture.list',result::text,false);
 -- The completion gate refuses while step 7 (and its media receipt) is open.
 PERFORM set_config('fixture.complete',public.complete_account_deletion_worker(public.fi(1),public.fi(2),live_fence)::text,false);
 -- Confirm before purge: attachment rows remain, so confirmation refuses.
 BEGIN
  PERFORM public.deletion_dm_media_cleanup_bridge(public.fi(1),public.fi(2),live_fence,'fixture-v1','confirm');
  RAISE EXCEPTION 'Confirm allowed before purge';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- Purge: the provider runs, rows go, the receipt is the exact path set.
 result:=public.deletion_dm_media_cleanup_bridge(public.fi(1),public.fi(2),live_fence,'fixture-v1','purge');
 PERFORM set_config('fixture.purge',result::text,false);
 -- Re-entry: purge returns the same ledger set and records nothing new.
 result:=public.deletion_dm_media_cleanup_bridge(public.fi(1),public.fi(2),live_fence,'fixture-v1','purge');
 PERFORM set_config('fixture.purge2',result::text,false);
 -- Confirm while the storage objects remain: refused, the run holds.
 BEGIN
  PERFORM public.deletion_dm_media_cleanup_bridge(public.fi(1),public.fi(2),live_fence,'fixture-v1','confirm');
  RAISE EXCEPTION 'Confirm allowed while storage objects remain';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ DECLARE p1 text; p2 text; p3 text; listed jsonb; purged jsonb;
BEGIN
 p1:=public.fi(10)||'/'||public.fi(2)||'/'||public.fi(11)||'/photo.jpg';
 p2:=public.fi(10)||'/'||public.fi(2)||'/'||public.fi(11)||'/photo-2048.jpg';
 p3:=public.fi(10)||'/'||public.fi(2)||'/'||public.fi(12)||'/voice.m4a';
 listed:=current_setting('fixture.list')::jsonb;
 purged:=current_setting('fixture.purge')::jsonb;
 IF jsonb_array_length(listed)<>3 OR NOT (listed @> jsonb_build_array(p1,p2,p3))
 THEN RAISE EXCEPTION 'List scope is not the exact authored set'; END IF;
 IF current_setting('fixture.complete')<>'false'
 THEN RAISE EXCEPTION 'Completion allowed before the media step checkpointed'; END IF;
 IF jsonb_array_length(purged)<>3 OR NOT (purged @> jsonb_build_array(p1,p2,p3))
 THEN RAISE EXCEPTION 'Purge receipt is not the exact authored set'; END IF;
 IF current_setting('fixture.purge2')::jsonb IS DISTINCT FROM purged
 THEN RAISE EXCEPTION 'Re-entry purge was not idempotent'; END IF;
 IF EXISTS(SELECT FROM hoop_dm_private.message_attachments WHERE sender_id=public.fi(2))
 THEN RAISE EXCEPTION 'Authored attachment rows remain after purge'; END IF;
 IF (SELECT count(*) FROM hoopcheck_deletion_private.dm_media_cleanup_paths WHERE request_id=public.fi(1))<>3
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.dm_media_cleanup_paths WHERE request_id=public.fi(1) AND storage_path NOT IN (p1,p2,p3))
 THEN RAISE EXCEPTION 'Ledger does not carry the exact path receipt'; END IF;
END $$;
-- The worker's Storage API pass, simulated at the catalog level.
DELETE FROM storage.objects WHERE bucket_id='hoop-dm-media' AND name IN (
 public.fi(10)||'/'||public.fi(2)||'/'||public.fi(11)||'/photo.jpg',
 public.fi(10)||'/'||public.fi(2)||'/'||public.fi(11)||'/photo-2048.jpg',
 public.fi(10)||'/'||public.fi(2)||'/'||public.fi(12)||'/voice.m4a');
SET ROLE service_role;
DO $$ DECLARE live_fence uuid:=current_setting('fixture.fence')::uuid; result jsonb;
BEGIN
 result:=public.deletion_dm_media_cleanup_bridge(public.fi(1),public.fi(2),live_fence,'fixture-v1','confirm');
 PERFORM set_config('fixture.confirm',result::text,false);
 -- Only now may step 7 checkpoint, with the composed step receipt.
 PERFORM set_config('fixture.checkpoint',public.checkpoint_account_deletion_worker(public.fi(1),public.fi(2),live_fence,'remove_user_media','approved_storage_and_provider_media_absent')::text,false);
END $$;
RESET ROLE;
DO $$ DECLARE confirmed jsonb:=current_setting('fixture.confirm')::jsonb;
BEGIN
 IF (confirmed->>'confirmed')<>'true' OR jsonb_array_length(confirmed->'paths')<>3
 THEN RAISE EXCEPTION 'Confirmation did not carry the exact receipt'; END IF;
 IF EXISTS(SELECT FROM hoopcheck_deletion_private.dm_media_cleanup_paths WHERE request_id=public.fi(1) AND confirmed_at IS NULL)
 THEN RAISE EXCEPTION 'Ledger rows left unconfirmed'; END IF;
 IF current_setting('fixture.checkpoint')<>'true'
 THEN RAISE EXCEPTION 'Step 7 checkpoint refused after media confirmation'; END IF;
END $$;
-- The foreign owner's media is untouched, in rows and in storage.
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM hoop_dm_private.message_attachments WHERE sender_id=public.fi(9))
 OR NOT EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoop-dm-media' AND name=public.fi(10)||'/'||public.fi(9)||'/'||public.fi(14)||'/other.jpg')
 THEN RAISE EXCEPTION 'Foreign owner media was touched'; END IF;
END $$;
