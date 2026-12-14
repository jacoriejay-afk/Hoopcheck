\set ON_ERROR_STOP on
DO $$ BEGIN
 IF current_database()<>'hoopcheck_deletion_storage_fixture' OR to_regnamespace('storage') IS NOT NULL THEN RAISE EXCEPTION 'Disposable Storage fixture required'; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='anon') THEN CREATE ROLE anon; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='authenticated') THEN CREATE ROLE authenticated; END IF;
 IF NOT EXISTS(SELECT FROM pg_roles WHERE rolname='service_role') THEN CREATE ROLE service_role; END IF;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA storage;
CREATE SCHEMA hoopcheck_deletion_private;
GRANT USAGE ON SCHEMA hoopcheck_deletion_private TO service_role;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT current_setting('request.jwt.claims',true)::jsonb$$;
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE hoopcheck_deletion_private.worker_state(request_id uuid PRIMARY KEY,policy_version text,fence uuid,next_step integer);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(request_id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE storage.buckets(id text PRIMARY KEY,type text,versioning_status text);
CREATE TABLE storage.objects(id uuid PRIMARY KEY,bucket_id text,name text,owner_id text,owner uuid,version text,archived_at timestamptz,is_delete_marker boolean NOT NULL DEFAULT false,is_versioned boolean NOT NULL DEFAULT false);
CREATE FUNCTION public.assert_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS (SELECT FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence)
$$;
CREATE FUNCTION public.fi(n integer) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
INSERT INTO public.account_deletion_requests VALUES(public.fi(1),public.fi(2));
INSERT INTO hoopcheck_deletion_private.worker_state VALUES(public.fi(1),'fixture-v1',public.fi(3),7);
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(public.fi(1),public.fi(2));
INSERT INTO storage.buckets VALUES('feed-images','STANDARD','DISABLED'),('other','STANDARD','DISABLED');
INSERT INTO storage.objects VALUES(public.fi(10),'feed-images','owned.png',public.fi(2)::text,public.fi(2),'v1',NULL,false,false),
 (public.fi(11),'feed-images','other.png',public.fi(4)::text,public.fi(4),'v2',NULL,false,false);
\ir ../candidates/appstore_deletion_storage_catalog_review_only.sql
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
SET ROLE service_role;
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.read_approved_deletion_storage(uuid,uuid,uuid,text,text,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Authenticated callers must not access the worker catalog'; END IF;
 BEGIN PERFORM public.read_approved_deletion_storage(public.fi(1),public.fi(2),public.fi(3),'plan'); RAISE EXCEPTION 'Approval bypassed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
INSERT INTO hoopcheck_deletion_private.storage_cleanup_approvals VALUES(public.fi(1),'fixture-v1',true,true);
SET ROLE service_role;
DO $$ DECLARE r jsonb; BEGIN
 r:=public.read_approved_deletion_storage(public.fi(1),public.fi(2),public.fi(3),'plan');
 IF jsonb_array_length(r->'objects')<>1 OR r->'objects'->0->>'path'<>'owned.png' THEN RAISE EXCEPTION 'Unexpected owner plan'; END IF;
 IF public.read_approved_deletion_storage(public.fi(1),public.fi(2),public.fi(3),'absent')->>'absent'<>'false' THEN RAISE EXCEPTION 'Absence false positive'; END IF;
 IF public.read_approved_deletion_storage(public.fi(1),public.fi(2),public.fi(3),'object','feed-images','owned.png')->>'version'<>'v1' THEN RAISE EXCEPTION 'Object proof missing'; END IF;
 BEGIN PERFORM public.read_approved_deletion_storage(public.fi(1),public.fi(2),public.fi(4),'plan'); RAISE EXCEPTION 'Stale lease bypassed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.read_approved_deletion_storage(public.fi(1),public.fi(2),public.fi(3),'object','feed-images','other.png');
   RAISE EXCEPTION 'Foreign object was readable';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Storage ownership or version history requires review' THEN RAISE; END IF; END;
END $$;
RESET ROLE;
UPDATE storage.objects SET archived_at=now(),is_versioned=true WHERE id=public.fi(10);
SET ROLE service_role;
DO $$ BEGIN
 BEGIN PERFORM public.read_approved_deletion_storage(public.fi(1),public.fi(2),public.fi(3),'plan');
   RAISE EXCEPTION 'Archived object was accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM<>'Storage ownership or version history requires review' THEN RAISE; END IF; END;
END $$;
RESET ROLE;
-- Simulate a confirmed API deletion in a disposable fixture; production uses the API.
DELETE FROM storage.objects WHERE id=public.fi(10);
SET ROLE service_role;
DO $$ BEGIN
 IF public.read_approved_deletion_storage(public.fi(1),public.fi(2),public.fi(3),'absent')->>'absent'<>'true' OR
 public.read_approved_deletion_storage(public.fi(1),public.fi(2),public.fi(3),'object','feed-images','owned.png') IS DISTINCT FROM 'null'::jsonb
 THEN RAISE EXCEPTION 'Verified owner absence not reconciled'; END IF;
END $$;
RESET ROLE;
\ir ../candidates/appstore_deletion_storage_catalog_rollback_review_only.sql
DO $$ BEGIN
 IF to_regprocedure('public.read_approved_deletion_storage(uuid,uuid,uuid,text,text,text)') IS NOT NULL
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.storage_cleanup_approvals)
 OR NOT EXISTS(SELECT FROM storage.objects WHERE id=public.fi(11))
 THEN RAISE EXCEPTION 'Rollback changed existing records or left worker entry point'; END IF;
END $$;
