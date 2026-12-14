-- Review only. Apply after combined/capability/social package; deletion scope expansion requires independent privacy review and authorization.
BEGIN; SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s';
DO $guard$ BEGIN
IF current_user<>'postgres' OR (SELECT md5(pg_get_functiondef(p.oid)) FROM pg_proc p WHERE p.oid='hoopcheck_deletion_private.erase_private_preferences(uuid,uuid,uuid)'::regprocedure) IS DISTINCT FROM '25536ae73931c2365b7f9e6375b5c344' OR (SELECT proacl::text FROM pg_proc p WHERE p.oid='hoopcheck_deletion_private.erase_private_preferences(uuid,uuid,uuid)'::regprocedure) IS DISTINCT FROM '{postgres=X/postgres,service_role=X/postgres}' THEN RAISE EXCEPTION 'Deletion worker baseline changed'; END IF;
IF NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='public.team_hq_staff'::regclass AND c.conname='team_hq_staff_invited_by_fkey' AND c.confrelid='auth.users'::regclass AND c.contype='f' AND c.confdeltype IN ('a','r')) THEN RAISE EXCEPTION 'Foreign key baseline changed: team_hq_staff_invited_by'; END IF;
IF NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='public.team_hq_invitations'::regclass AND c.conname='team_hq_invitations_invited_by_fkey' AND c.confrelid='auth.users'::regclass AND c.contype='f' AND c.confdeltype IN ('a','r')) THEN RAISE EXCEPTION 'Foreign key baseline changed: team_hq_invitations_invited_by'; END IF;
IF NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='public.team_hq_invitations'::regclass AND c.conname='team_hq_invitations_accepted_by_fkey' AND c.confrelid='auth.users'::regclass AND c.contype='f' AND c.confdeltype IN ('a','r')) THEN RAISE EXCEPTION 'Foreign key baseline changed: team_hq_invitations_accepted_by'; END IF;
IF NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='public.team_hq_audit'::regclass AND c.conname='team_hq_audit_club_id_fkey' AND c.confrelid='public.teams'::regclass AND c.contype='f' AND c.confdeltype IN ('a','r')) THEN RAISE EXCEPTION 'Foreign key baseline changed: team_hq_audit_club_id'; END IF;
IF NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='public.team_hq_audit'::regclass AND c.conname='team_hq_audit_actor_id_fkey' AND c.confrelid='auth.users'::regclass AND c.contype='f' AND c.confdeltype IN ('a','r')) THEN RAISE EXCEPTION 'Foreign key baseline changed: team_hq_audit_actor_id'; END IF;
IF NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='public.team_hq_audit'::regclass AND c.conname='team_hq_audit_target_user_id_fkey' AND c.confrelid='auth.users'::regclass AND c.contype='f' AND c.confdeltype IN ('a','r')) THEN RAISE EXCEPTION 'Foreign key baseline changed: team_hq_audit_target_user_id'; END IF;
IF NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='public.team_roster_spots'::regclass AND c.conname='team_roster_spots_team_id_fkey' AND c.confrelid='public.teams'::regclass AND c.contype='f' AND c.confdeltype IN ('a','r')) THEN RAISE EXCEPTION 'Foreign key baseline changed: team_roster_spots_team_id'; END IF;
IF NOT EXISTS(SELECT FROM pg_constraint c WHERE c.conrelid='public.team_roster_spots'::regclass AND c.conname='team_roster_spots_created_by_fkey' AND c.confrelid='public.profiles'::regclass AND c.contype='f' AND c.confdeltype IN ('a','r')) THEN RAISE EXCEPTION 'Foreign key baseline changed: team_roster_spots_created_by'; END IF;
END $guard$;
ALTER TABLE public.team_hq_staff DROP CONSTRAINT team_hq_staff_invited_by_fkey, ADD CONSTRAINT team_hq_staff_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.team_hq_invitations DROP CONSTRAINT team_hq_invitations_invited_by_fkey, ADD CONSTRAINT team_hq_invitations_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.team_hq_invitations DROP CONSTRAINT team_hq_invitations_accepted_by_fkey, ADD CONSTRAINT team_hq_invitations_accepted_by_fkey FOREIGN KEY (accepted_by) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.team_hq_audit DROP CONSTRAINT team_hq_audit_club_id_fkey, ADD CONSTRAINT team_hq_audit_club_id_fkey FOREIGN KEY (club_id) REFERENCES public.teams(id) ON DELETE CASCADE;
ALTER TABLE public.team_hq_audit DROP CONSTRAINT team_hq_audit_actor_id_fkey, ADD CONSTRAINT team_hq_audit_actor_id_fkey FOREIGN KEY (actor_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.team_hq_audit DROP CONSTRAINT team_hq_audit_target_user_id_fkey, ADD CONSTRAINT team_hq_audit_target_user_id_fkey FOREIGN KEY (target_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.team_roster_spots DROP CONSTRAINT team_roster_spots_team_id_fkey, ADD CONSTRAINT team_roster_spots_team_id_fkey FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;
ALTER TABLE public.team_roster_spots DROP CONSTRAINT team_roster_spots_created_by_fkey, ADD CONSTRAINT team_roster_spots_created_by_fkey FOREIGN KEY (created_by) REFERENCES public.profiles(id) ON DELETE CASCADE;
CREATE OR REPLACE FUNCTION hoopcheck_deletion_private.erase_private_preferences(p_request uuid, p_owner uuid, p_fence uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE
 tables text[]:=ARRAY['fan_feed_archives','fan_live_game_reminders','feed_post_archives','feed_post_bookmarks','user_preferences','user_watchlists'];
 t text; relation oid; remaining boolean;
BEGIN
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_owner::text,17001));
 PERFORM 1 FROM hoopcheck_deletion_private.worker_state w JOIN public.account_deletion_requests r ON r.id=w.request_id
 WHERE w.request_id=p_request AND r.user_id=p_owner AND w.fence=p_fence FOR UPDATE OF r,w;
 IF NOT FOUND OR NOT public.assert_account_deletion_worker(p_request,p_owner,p_fence)
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.worker_state w WHERE w.request_id=p_request AND w.next_step=8)
 OR (SELECT count(*) FROM hoopcheck_deletion_private.worker_receipts r WHERE r.request_id=p_request AND r.step_number BETWEEN 1 AND 7)<>7
 OR NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.request_id=p_request AND f.owner_id=p_owner)
 THEN RETURN false; END IF;
 -- Fixed allowlist only. Validate every relation and hold a lock against
 -- schema changes before starting any deletes. Fail atomically on drift.
 FOREACH t IN ARRAY tables LOOP
  relation:=to_regclass(format('public.%I',t));
  IF relation IS NULL THEN RAISE EXCEPTION 'Approved preference table missing'; END IF;
  EXECUTE format('LOCK TABLE public.%I IN SHARE ROW EXCLUSIVE MODE',t);
  IF NOT EXISTS(SELECT 1 FROM pg_catalog.pg_class c WHERE c.oid=relation AND c.relkind='r')
  OR NOT EXISTS(SELECT 1 FROM pg_catalog.pg_attribute a WHERE a.attrelid=relation AND a.attname='user_id' AND a.atttypid='uuid'::regtype AND NOT a.attisdropped)
  OR EXISTS(SELECT 1 FROM pg_catalog.pg_constraint c WHERE c.contype='f' AND c.confrelid=relation)
  OR EXISTS(SELECT 1 FROM pg_catalog.pg_trigger g WHERE g.tgrelid=relation AND NOT g.tgisinternal)
  OR EXISTS(SELECT 1 FROM pg_catalog.pg_rewrite rw WHERE rw.ev_class=relation)
  OR EXISTS(SELECT 1 FROM pg_catalog.pg_inherits i WHERE i.inhrelid=relation OR i.inhparent=relation)
  THEN RAISE EXCEPTION 'Preference cleanup scope drift'; END IF;
 END LOOP;
 IF NOT public.assert_account_deletion_worker(p_request,p_owner,p_fence) THEN RETURN false; END IF;
 FOREACH t IN ARRAY tables LOOP
  EXECUTE format('DELETE FROM public.%I WHERE user_id=$1',t) USING p_owner;
  EXECUTE format('SELECT EXISTS(SELECT 1 FROM public.%I WHERE user_id=$1)',t) INTO remaining USING p_owner;
  IF remaining THEN RAISE EXCEPTION 'Preference cleanup not confirmed'; END IF;
 END LOOP;
 -- Erase invitations involving the verified email or identity, all direct
 -- staff grants (including those issued by the deleting owner), and personal
 -- audit entries. Cascades cover the final identity/profile deletion.
 DELETE FROM public.team_hq_invitations i WHERE i.invited_by=p_owner OR i.accepted_by=p_owner OR EXISTS(SELECT FROM auth.users u WHERE u.id=p_owner AND u.email_confirmed_at IS NOT NULL AND u.email IS NOT NULL AND lower(btrim(u.email))=lower(btrim(i.invitee_email)));
 DELETE FROM public.team_hq_staff s WHERE s.user_id=p_owner OR s.invited_by=p_owner;
 DELETE FROM public.team_hq_audit a WHERE a.actor_id=p_owner OR a.target_user_id=p_owner;
 DELETE FROM public.team_manager_alert_preferences WHERE user_id=p_owner;
 DELETE FROM public.team_manager_review_delivery WHERE user_id=p_owner;
 DELETE FROM public.team_roster_spots WHERE created_by=p_owner;
 DELETE FROM public.review_official_responses WHERE responder_id=p_owner;
 IF EXISTS(SELECT FROM public.team_hq_invitations i WHERE i.invited_by=p_owner OR i.accepted_by=p_owner OR EXISTS(SELECT FROM auth.users u WHERE u.id=p_owner AND u.email_confirmed_at IS NOT NULL AND u.email IS NOT NULL AND lower(btrim(u.email))=lower(btrim(i.invitee_email)))) OR EXISTS(SELECT FROM public.team_hq_staff s WHERE s.user_id=p_owner OR s.invited_by=p_owner) OR EXISTS(SELECT FROM public.team_hq_audit a WHERE a.actor_id=p_owner OR a.target_user_id=p_owner) OR EXISTS(SELECT FROM public.team_manager_alert_preferences WHERE user_id=p_owner) OR EXISTS(SELECT FROM public.team_manager_review_delivery WHERE user_id=p_owner) OR EXISTS(SELECT FROM public.team_roster_spots WHERE created_by=p_owner) OR EXISTS(SELECT FROM public.review_official_responses WHERE responder_id=p_owner) THEN RAISE EXCEPTION 'Team HQ deletion cleanup not confirmed'; END IF;
 IF NOT public.assert_account_deletion_worker(p_request,p_owner,p_fence) THEN RAISE EXCEPTION 'Preference cleanup lease expired' USING ERRCODE='42501'; END IF;
 RETURN true;
END $function$
;
DO $verify$ BEGIN IF (SELECT proacl::text FROM pg_proc WHERE oid='hoopcheck_deletion_private.erase_private_preferences(uuid,uuid,uuid)'::regprocedure) IS DISTINCT FROM '{postgres=X/postgres,service_role=X/postgres}' THEN RAISE EXCEPTION 'Worker ACL drift'; END IF; END $verify$;
ROLLBACK;
