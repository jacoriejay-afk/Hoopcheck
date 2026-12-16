-- Synthetic accounts only. No external provider, scheduler or real device.
INSERT INTO auth.users(id,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
VALUES
 ('ac000000-0000-4000-8000-000000000001','authenticated','admin-owner-fixture@invalid.example',now(),'{}','{}',now(),now()),
 ('ac000000-0000-4000-8000-000000000002','authenticated','admin-staff-fixture@invalid.example',now(),'{}','{}',now(),now()),
 ('ac000000-0000-4000-8000-000000000003','authenticated','admin-member-fixture@invalid.example',now(),'{}','{}',now(),now());
INSERT INTO auth.sessions(id,user_id,not_after) VALUES
 ('ac100000-0000-4000-8000-000000000001','ac000000-0000-4000-8000-000000000001',now()+interval '1 hour'),
 ('ac100000-0000-4000-8000-000000000002','ac000000-0000-4000-8000-000000000002',now()+interval '1 hour'),
 ('ac100000-0000-4000-8000-000000000003','ac000000-0000-4000-8000-000000000003',now()+interval '1 hour'),
 ('ac100000-0000-4000-8000-000000000004','ac000000-0000-4000-8000-000000000001',now()-interval '1 hour');
INSERT INTO public.admin_roles(user_id,role) VALUES
 ('ac000000-0000-4000-8000-000000000001','admin'),('ac000000-0000-4000-8000-000000000002','moderator');
INSERT INTO hoopcheck_security.owner_accounts(user_id) VALUES ('ac000000-0000-4000-8000-000000000001');

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.hc_public_announcement) THEN RAISE EXCEPTION 'Hidden announcement leaked'; END IF;
 IF (SELECT count(*) FROM public.hc_runtime_controls)<>1 THEN RAISE EXCEPTION 'Public availability missing'; END IF;
 IF has_function_privilege(current_user,'public.hc_admin_push_enqueue()','EXECUTE') THEN RAISE EXCEPTION 'Anonymous worker access'; END IF;
END $$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"ac000000-0000-4000-8000-000000000001","session_id":"ac100000-0000-4000-8000-000000000001","aal":"aal2"}',true);
DO $$ BEGIN
 IF public.confirm_active_account_session() IS DISTINCT FROM true OR public.is_approved_claim_owner() IS DISTINCT FROM true OR public.get_current_user_admin_role() IS DISTINCT FROM 'admin' THEN RAISE EXCEPTION 'Owner fixture not authorized'; END IF;
 INSERT INTO public.hc_admin_alert_preferences(user_id,inbox_filter) VALUES(auth.uid(),'billing');
 UPDATE public.hc_public_announcement SET enabled=true,title='Acceptance fixture',body='Synthetic notice',revision=1 WHERE id=1;
 IF NOT FOUND THEN RAISE EXCEPTION 'Owner announcement update failed'; END IF;
 UPDATE public.hc_runtime_controls SET feed_publication_paused=true,fan_feed_publication_paused=true,revision=1 WHERE id=1;
 IF NOT FOUND THEN RAISE EXCEPTION 'Owner runtime update failed'; END IF;
 IF (SELECT count(*) FROM public.hc_announcement_audit)<>1 OR (SELECT count(*) FROM public.hc_runtime_controls_audit)<>1 THEN RAISE EXCEPTION 'Audit write missing'; END IF;
 BEGIN
  UPDATE public.hc_runtime_controls SET revision=1 WHERE id=1;
  RAISE EXCEPTION 'Stale revision accepted';
 EXCEPTION WHEN serialization_failure THEN NULL; END;
 IF has_function_privilege(current_user,'public.hc_admin_push_enqueue()','EXECUTE') THEN RAISE EXCEPTION 'Client worker access'; END IF;
 BEGIN
  PERFORM public.hc_my_admin_push_device('ac200000-0000-4000-8000-000000000001','ExpoPushToken[synthetic_only_123456789]',false);
  RAISE EXCEPTION 'Disabled push accepted registration';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;

SET LOCAL ROLE anon;
SELECT set_config('request.jwt.claims','{"role":"anon"}',true);
DO $$ BEGIN
 IF (SELECT count(*) FROM public.hc_public_announcement WHERE enabled AND title='Acceptance fixture')<>1 THEN RAISE EXCEPTION 'Published notice missing'; END IF;
END $$;
RESET ROLE;

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"ac000000-0000-4000-8000-000000000002","session_id":"ac100000-0000-4000-8000-000000000002","aal":"aal2"}',true);
DO $$ BEGIN
 INSERT INTO public.hc_admin_alert_preferences(user_id,inbox_filter) VALUES(auth.uid(),'security');
 IF EXISTS(SELECT FROM public.hc_admin_alert_preferences WHERE user_id<>auth.uid()) THEN RAISE EXCEPTION 'Cross-account preference exposure'; END IF;
 UPDATE public.hc_public_announcement SET revision=2 WHERE id=1;
 IF FOUND THEN RAISE EXCEPTION 'Moderator changed announcement'; END IF;
 UPDATE public.hc_runtime_controls SET revision=2 WHERE id=1;
 IF FOUND THEN RAISE EXCEPTION 'Moderator changed runtime controls'; END IF;
END $$;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"ac000000-0000-4000-8000-000000000003","session_id":"ac100000-0000-4000-8000-000000000003","aal":"aal2"}',true);
DO $$ BEGIN
 BEGIN
  INSERT INTO public.hc_admin_alert_preferences(user_id,inbox_filter) VALUES(auth.uid(),'all');
  RAISE EXCEPTION 'Nonstaff preference allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"ac000000-0000-4000-8000-000000000001","session_id":"ac100000-0000-4000-8000-000000000004","aal":"aal2"}',true);
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.hc_admin_alert_preferences) THEN RAISE EXCEPTION 'Expired session preference leak'; END IF;
 UPDATE public.hc_public_announcement SET revision=2 WHERE id=1;
 IF FOUND THEN RAISE EXCEPTION 'Expired session announcement change'; END IF;
 UPDATE public.hc_runtime_controls SET revision=2 WHERE id=1;
 IF FOUND THEN RAISE EXCEPTION 'Expired session runtime change'; END IF;
END $$;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"ac000000-0000-4000-8000-000000000001","session_id":"ac100000-0000-4000-8000-000000000001","aal":"aal1"}',true);
DO $$ BEGIN
 UPDATE public.hc_runtime_controls SET revision=2 WHERE id=1;
 IF FOUND THEN RAISE EXCEPTION 'AAL1 changed owner controls'; END IF;
END $$;
RESET ROLE;

-- Inspect actual installed triggers without inserting invalid content into unrelated tables.
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.feed_posts'::regclass AND tgname='hc_guard_new_feed_publication' AND tgenabled='O')
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.fan_feed_posts'::regclass AND tgname='hc_guard_new_fan_feed_publication' AND tgenabled='O') THEN RAISE EXCEPTION 'Publication trigger missing'; END IF;
 IF EXISTS(SELECT FROM hc_admin_push_private.config WHERE enabled) THEN RAISE EXCEPTION 'Push unexpectedly enabled'; END IF;
END $$;
-- Enable solely within the uncommitted disposable rehearsal.
UPDATE hc_admin_push_private.config SET enabled=true WHERE id;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"role":"authenticated","sub":"ac000000-0000-4000-8000-000000000001","session_id":"ac100000-0000-4000-8000-000000000001","aal":"aal2"}',true);
DO $$ BEGIN
 IF public.hc_my_admin_push_device('ac200000-0000-4000-8000-000000000001','ExpoPushToken[synthetic_only_123456789]',false) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Registration failed'; END IF;
 IF public.hc_my_admin_push_status('ac200000-0000-4000-8000-000000000001') IS DISTINCT FROM true THEN RAISE EXCEPTION 'Registration readback failed'; END IF;
 IF public.hc_my_admin_push_device('ac200000-0000-4000-8000-000000000001',NULL,true) IS DISTINCT FROM true THEN RAISE EXCEPTION 'Device revocation failed'; END IF;
 IF public.hc_my_admin_push_status('ac200000-0000-4000-8000-000000000001') IS DISTINCT FROM false THEN RAISE EXCEPTION 'Revoked device still active'; END IF;
END $$;
RESET ROLE;
SELECT 'ADMIN_DB_ACCEPTANCE_OK' AS result;
