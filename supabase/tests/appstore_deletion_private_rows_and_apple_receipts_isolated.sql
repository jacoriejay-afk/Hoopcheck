\set ON_ERROR_STOP on
DO $$ BEGIN
 IF to_regnamespace('hoopcheck_deletion_private') IS NOT NULL OR to_regnamespace('hoopcheck_apple_private') IS NOT NULL
 THEN RAISE EXCEPTION 'Disposable fixture required'; END IF;
 CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
END $$;
CREATE SCHEMA auth;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE SCHEMA hoopcheck_apple_private;
GRANT USAGE ON SCHEMA hoopcheck_deletion_private TO service_role;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT current_setting('request.jwt.claims',true)::jsonb $$;
CREATE FUNCTION public.fi(n int) RETURNS uuid LANGUAGE sql IMMUTABLE AS $$ SELECT ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid $$;
CREATE TABLE public.account_deletion_requests(id uuid PRIMARY KEY,user_id uuid);
CREATE TABLE hoopcheck_deletion_private.worker_state(request_id uuid PRIMARY KEY,policy_version text,fence uuid,next_step int);
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(request_id uuid PRIMARY KEY,owner_id uuid);
CREATE TABLE hoopcheck_deletion_private.worker_receipts(request_id uuid,step_number int,receipt text,PRIMARY KEY(request_id,step_number));
CREATE TABLE hoopcheck_deletion_private.apple_revocation_receipts(request_id uuid,apple_subject text);
CREATE TABLE hoopcheck_apple_private.authorization_vault(owner_id uuid);
CREATE TABLE public.notifications(user_id uuid);
CREATE TABLE public.feed_post_bookmarks(user_id uuid);
CREATE TABLE public.feed_post_archives(user_id uuid);
CREATE TABLE public.hoop_group_members(user_id uuid);
CREATE FUNCTION public.assert_account_deletion_worker(p_request uuid,p_owner uuid,p_fence uuid) RETURNS boolean LANGUAGE sql AS $$
 SELECT EXISTS(SELECT FROM public.account_deletion_requests r JOIN hoopcheck_deletion_private.worker_state w ON w.request_id=r.id
  WHERE r.id=p_request AND r.user_id=p_owner AND w.fence=p_fence)
$$;
\ir ../candidates/appstore_deletion_private_rows_and_apple_receipts_review_only.sql
INSERT INTO public.account_deletion_requests VALUES(public.fi(1),public.fi(2)),(public.fi(7),public.fi(8));
INSERT INTO hoopcheck_deletion_private.worker_state VALUES(public.fi(1),'fixture-policy',public.fi(3),8);
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES(public.fi(1),public.fi(2));
INSERT INTO hoopcheck_deletion_private.private_rows_approvals VALUES(public.fi(1),'fixture-policy',true,true,false,true);
INSERT INTO hoopcheck_deletion_private.apple_revocation_receipts VALUES(public.fi(1),'synthetic-apple-subject'),(public.fi(7),'other-apple-subject');
INSERT INTO public.notifications VALUES(public.fi(2)),(public.fi(8));
INSERT INTO public.feed_post_bookmarks VALUES(public.fi(2)),(public.fi(8));
INSERT INTO public.feed_post_archives VALUES(public.fi(2)),(public.fi(8));
INSERT INTO public.hoop_group_members VALUES(public.fi(2)),(public.fi(8));
SELECT set_config('request.jwt.claims','{"role":"service_role"}',false);
SET ROLE service_role;
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.erase_approved_deletion_private_rows(uuid,uuid,uuid,text)','EXECUTE')
 OR has_function_privilege('authenticated','public.verify_approved_deletion_private_rows_absent(uuid,uuid,uuid,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Public access granted'; END IF;
 IF public.erase_approved_deletion_private_rows(public.fi(1),public.fi(2),public.fi(3),'fixture-policy')
 THEN RAISE EXCEPTION 'Apple receipt retention clearance ignored'; END IF;
END $$;
RESET ROLE;
UPDATE hoopcheck_deletion_private.private_rows_approvals SET apple_receipt_retention_cleared=true;
DO $$ BEGIN
 IF public.erase_approved_deletion_private_rows(public.fi(1),public.fi(2),public.fi(3),'fixture-policy')
 THEN RAISE EXCEPTION 'Missing Apple revocation checkpoint ignored'; END IF;
END $$;
INSERT INTO hoopcheck_deletion_private.worker_receipts VALUES(public.fi(1),6,'apple_revocations_verified');
INSERT INTO hoopcheck_apple_private.authorization_vault VALUES(public.fi(2));
DO $$ BEGIN
 IF public.erase_approved_deletion_private_rows(public.fi(1),public.fi(2),public.fi(3),'fixture-policy')
 THEN RAISE EXCEPTION 'Unexpected live credential ignored'; END IF;
END $$;
DELETE FROM hoopcheck_apple_private.authorization_vault;
SET ROLE service_role;
DO $$ BEGIN
 IF public.erase_approved_deletion_private_rows(public.fi(1),public.fi(8),public.fi(3),'fixture-policy')
 OR public.erase_approved_deletion_private_rows(public.fi(1),public.fi(2),public.fi(7),'fixture-policy')
 OR public.erase_approved_deletion_private_rows(public.fi(1),public.fi(2),public.fi(3),'wrong-policy')
 OR public.verify_approved_deletion_private_rows_absent(public.fi(1),public.fi(2),public.fi(3),'fixture-policy')
 THEN RAISE EXCEPTION 'Owner, step, fence or policy scope incorrect'; END IF;
 IF NOT public.erase_approved_deletion_private_rows(public.fi(1),public.fi(2),public.fi(3),'fixture-policy')
 OR NOT public.erase_approved_deletion_private_rows(public.fi(1),public.fi(2),public.fi(3),'fixture-policy')
 THEN RAISE EXCEPTION 'Approved erasure or idempotent receipt reuse failed'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_deletion_private.private_rows_receipts r WHERE request_id=public.fi(1)
  AND notifications=1 AND saved_posts=1 AND archived_posts=1 AND group_memberships=1 AND apple_receipts=1)
 OR NOT EXISTS(SELECT FROM public.notifications WHERE user_id=public.fi(8))
 OR NOT EXISTS(SELECT FROM public.feed_post_bookmarks WHERE user_id=public.fi(8))
 OR NOT EXISTS(SELECT FROM public.feed_post_archives WHERE user_id=public.fi(8))
 OR NOT EXISTS(SELECT FROM public.hoop_group_members WHERE user_id=public.fi(8))
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.apple_revocation_receipts WHERE request_id=public.fi(7))
 THEN RAISE EXCEPTION 'Unapproved data rewritten or aggregate receipt not recorded'; END IF;
END $$;
UPDATE hoopcheck_deletion_private.worker_state SET next_step=10;
SET ROLE service_role;
DO $$ BEGIN
 IF NOT public.verify_approved_deletion_private_rows_absent(public.fi(1),public.fi(2),public.fi(3),'fixture-policy')
 THEN RAISE EXCEPTION 'Positive post-deletion absence not proved'; END IF;
END $$;
RESET ROLE;
INSERT INTO public.notifications VALUES(public.fi(2));
SET ROLE service_role;
DO $$ BEGIN
 IF public.verify_approved_deletion_private_rows_absent(public.fi(1),public.fi(2),public.fi(3),'fixture-policy')
 THEN RAISE EXCEPTION 'Late household record was missed by independent proof'; END IF;
END $$;
RESET ROLE;
