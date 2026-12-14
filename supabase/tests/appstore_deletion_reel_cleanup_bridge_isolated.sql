\set ON_ERROR_STOP on
DO $$ BEGIN
 IF to_regnamespace('hoopcheck_deletion_private') IS NOT NULL OR to_regnamespace('hoopcheck_reel_submission_private') IS NOT NULL
 THEN RAISE EXCEPTION 'Disposable fixture required'; END IF;
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE SCHEMA hoopcheck_reel_submission_private;
GRANT USAGE ON SCHEMA hoopcheck_deletion_private TO service_role;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claims',true)::jsonb $$;
CREATE FUNCTION public.fi(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE hoopcheck_deletion_private.worker_state(request_id uuid PRIMARY KEY,policy_version text,fence uuid,next_step int);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(request_id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE hoopcheck_deletion_private.reel_erasure_approvals(request_id uuid PRIMARY KEY,policy_version text,legal_hold_cleared bool,provider_retention_cleared bool);
CREATE TABLE hoopcheck_reel_submission_private.work(post_id uuid PRIMARY KEY,owner_id uuid,state text,upload_id text,asset_id text,moderation_id text);
CREATE TABLE hoopcheck_reel_submission_private.requests(post_id uuid PRIMARY KEY,owner_id uuid,state text);
CREATE TABLE hoopcheck_reel_submission_private.reviews(post_id uuid PRIMARY KEY,revoked_at timestamptz,decision text);
CREATE TABLE hoopcheck_reel_submission_private.config(singleton bool PRIMARY KEY);
CREATE FUNCTION public.assert_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql AS $$
 SELECT EXISTS(SELECT FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
  WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence)
$$;
\ir ../candidates/hoopreels_provider_cleanup_review_only.sql
\ir ../candidates/appstore_deletion_reel_cleanup_bridge_review_only.sql
INSERT INTO public.account_deletion_requests VALUES(public.fi(1),public.fi(2));
INSERT INTO hoopcheck_deletion_private.worker_state VALUES(public.fi(1),'fixture-v1',public.fi(3),7);
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(public.fi(1),public.fi(2));
INSERT INTO hoopcheck_deletion_private.reel_erasure_approvals VALUES(public.fi(1),'fixture-v1',true,false);
INSERT INTO hoopcheck_reel_submission_private.config VALUES(true,true);
INSERT INTO hoopcheck_reel_submission_private.work VALUES
 (public.fi(7),public.fi(2),'human_review','upload_fixture','asset_fixture',NULL),
 (public.fi(8),public.fi(2),'claimed',NULL,NULL,NULL),
 (public.fi(9),public.fi(4),'issued','upload_other',NULL,NULL);
INSERT INTO hoopcheck_reel_submission_private.requests VALUES
 (public.fi(7),public.fi(2),'withdrawn'),(public.fi(8),public.fi(2),'withdrawn'),(public.fi(9),public.fi(4),'withdrawn');
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
SET ROLE service_role;
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.deletion_reel_cleanup_bridge(uuid,uuid,uuid,text,text,uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'Authenticated callers may not access deletion cleanup'; END IF;
 BEGIN
  PERFORM public.deletion_reel_cleanup_bridge(public.fi(1),public.fi(2),public.fi(3),'fixture-v1','list');
  RAISE EXCEPTION 'Missing retention clearance allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.reel_erasure_approvals SET provider_retention_cleared=true;
SET ROLE service_role;
DO $$ DECLARE result jsonb; cleanup_fence uuid; BEGIN
 result:=public.deletion_reel_cleanup_bridge(public.fi(1),public.fi(2),public.fi(3),'fixture-v1','list');
 IF result IS DISTINCT FROM jsonb_build_array(public.fi(7))
 THEN RAISE EXCEPTION 'Foreign, provider-free or missing candidate'; END IF;
 BEGIN
  PERFORM public.deletion_reel_cleanup_bridge(public.fi(1),public.fi(2),public.fi(4),'fixture-v1','claim',public.fi(7));
  RAISE EXCEPTION 'Old fence accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM public.deletion_reel_cleanup_bridge(public.fi(1),public.fi(2),public.fi(3),'fixture-v1','claim',public.fi(9));
  RAISE EXCEPTION 'Foreign target accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 result:=public.deletion_reel_cleanup_bridge(public.fi(1),public.fi(2),public.fi(3),'fixture-v1','claim',public.fi(7));
 IF result->>'upload_id'<>'upload_fixture' OR result->>'asset_id'<>'asset_fixture'
 THEN RAISE EXCEPTION 'Missing exact cleanup receipt'; END IF;
 cleanup_fence:=(result->>'fence')::uuid;
 IF public.deletion_reel_cleanup_bridge(public.fi(1),public.fi(2),public.fi(3),'fixture-v1','confirm',public.fi(7),public.fi(5)) IS DISTINCT FROM 'false'::jsonb
 THEN RAISE EXCEPTION 'Wrong cleanup fence accepted'; END IF;
 IF public.deletion_reel_cleanup_bridge(public.fi(1),public.fi(2),public.fi(3),'fixture-v1','confirm',public.fi(7),cleanup_fence) IS DISTINCT FROM 'true'::jsonb
 THEN RAISE EXCEPTION 'Cleanup not recorded'; END IF;
 IF public.deletion_reel_cleanup_bridge(public.fi(1),public.fi(2),public.fi(3),'fixture-v1','list') IS DISTINCT FROM '[]'::jsonb
 THEN RAISE EXCEPTION 'Confirmed candidate remains'; END IF;
END $$;
RESET ROLE;
UPDATE hoopcheck_reel_submission_private.config SET cleanup_enabled=false;
SET ROLE service_role;
DO $$ BEGIN
 BEGIN
  PERFORM public.deletion_reel_cleanup_bridge(public.fi(1),public.fi(2),public.fi(3),'fixture-v1','list');
  RAISE EXCEPTION 'Worker active after disabling cleanup';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
