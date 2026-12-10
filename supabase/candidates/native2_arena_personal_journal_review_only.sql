-- REVIEW ONLY: isolated Personal Check-in candidate, never a production migration.
-- Requires independent approval of retention/export/deletion integration, private schema
-- exclusion from the Data API, membership, concurrency and complete rollback.
BEGIN;
CREATE SCHEMA hoopcheck_arena_personal;
REVOKE ALL ON SCHEMA hoopcheck_arena_personal FROM PUBLIC,anon,authenticated,service_role;
GRANT USAGE ON SCHEMA hoopcheck_arena_personal TO authenticated;

-- The database write boundary is disabled even if a caller invokes the public RPC directly.
CREATE TABLE hoopcheck_arena_personal.release_gate(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton IS TRUE),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_arena_personal.release_gate(singleton,enabled) VALUES(true,false);
ALTER TABLE hoopcheck_arena_personal.release_gate ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_arena_personal.release_gate FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_arena_personal.release_gate FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON hoopcheck_arena_personal.release_gate TO authenticated;
CREATE POLICY arena_personal_gate_read ON hoopcheck_arena_personal.release_gate FOR SELECT TO authenticated USING (singleton IS TRUE);

CREATE TABLE hoopcheck_arena_personal.entries(
 id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),
 owner_id uuid NOT NULL DEFAULT auth.uid() REFERENCES public.profiles(id) ON DELETE CASCADE,
 attended_on date NOT NULL,
 game_label text NOT NULL DEFAULT '',
 venue_label text NOT NULL DEFAULT '',
 recorded_at timestamptz NOT NULL DEFAULT pg_catalog.clock_timestamp(),
 consent boolean NOT NULL CHECK(consent IS TRUE),
 CHECK(pg_catalog.char_length(game_label)<=120 AND game_label=pg_catalog.btrim(game_label) AND game_label !~ '[[:cntrl:]]'),
 CHECK(pg_catalog.char_length(venue_label)<=120 AND venue_label=pg_catalog.btrim(venue_label) AND venue_label !~ '[[:cntrl:]]')
);
CREATE UNIQUE INDEX arena_personal_entries_identity_idx ON hoopcheck_arena_personal.entries(owner_id,attended_on,pg_catalog.lower(game_label),pg_catalog.lower(venue_label));
CREATE INDEX arena_personal_entries_history_idx ON hoopcheck_arena_personal.entries(owner_id,recorded_at DESC,id);
ALTER TABLE hoopcheck_arena_personal.entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_arena_personal.entries FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_arena_personal.entries FROM PUBLIC,anon,authenticated,service_role;
GRANT SELECT ON hoopcheck_arena_personal.entries TO authenticated;
GRANT INSERT(attended_on,game_label,venue_label,consent) ON hoopcheck_arena_personal.entries TO authenticated;
CREATE POLICY arena_personal_owner_read ON hoopcheck_arena_personal.entries FOR SELECT TO authenticated
 USING (owner_id=(SELECT auth.uid()) AND (SELECT hoopcheck_deletion_private.active_caller_session()) AND (SELECT hoopcheck_security.mfa_satisfied()));
CREATE POLICY arena_personal_owner_insert ON hoopcheck_arena_personal.entries FOR INSERT TO authenticated
 WITH CHECK (owner_id=(SELECT auth.uid()) AND (SELECT hoopcheck_deletion_private.active_caller_session()) AND (SELECT hoopcheck_security.mfa_satisfied()));

-- A caller-bound, invoker trigger protects every insert, not just the application route.
-- Serialize against the existing account-deletion freeze lock before checking session state.
-- No new grants on account deletion records or frozen_accounts.
CREATE FUNCTION hoopcheck_arena_personal.guard_insert() RETURNS trigger
 LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE today date; t timestamptz;
BEGIN
 IF auth.uid() IS NULL OR NEW.owner_id IS DISTINCT FROM auth.uid()
 OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' OR NEW.consent IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Personal check-in unavailable' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(NEW.owner_id::text,17001));
 IF hoopcheck_deletion_private.active_caller_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=NEW.owner_id AND p.moderation_status='normal' AND p.account_type IN ('player','fan'))
 OR NOT EXISTS(SELECT 1 FROM public.membership_entitlements m WHERE m.user_id=NEW.owner_id AND m.plan IN ('pro','premium') AND m.status IN ('active','trialing') AND (m.current_period_end IS NULL OR m.current_period_end>pg_catalog.clock_timestamp()))
 THEN RAISE EXCEPTION 'Personal check-in unavailable' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM hoopcheck_arena_personal.release_gate WHERE singleton IS TRUE AND enabled IS TRUE)
 THEN RAISE EXCEPTION 'Personal check-in unavailable' USING ERRCODE='42501'; END IF;
 t:=pg_catalog.clock_timestamp(); today:=(t AT TIME ZONE 'UTC')::date;
 IF NEW.attended_on IS NULL OR NEW.attended_on NOT BETWEEN today-30 AND today+1
 THEN RAISE EXCEPTION 'Personal check-in date unavailable' USING ERRCODE='22023'; END IF;
 NEW.recorded_at:=t;
 IF EXISTS(SELECT 1 FROM hoopcheck_arena_personal.entries e WHERE e.owner_id=NEW.owner_id AND e.attended_on=NEW.attended_on AND pg_catalog.lower(e.game_label)=pg_catalog.lower(NEW.game_label) AND pg_catalog.lower(e.venue_label)=pg_catalog.lower(NEW.venue_label)) THEN RETURN NEW; END IF;
 RETURN NEW;
END $f$;
REVOKE ALL ON FUNCTION hoopcheck_arena_personal.guard_insert() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION hoopcheck_arena_personal.guard_insert() TO authenticated;
CREATE TRIGGER arena_personal_guard BEFORE INSERT ON hoopcheck_arena_personal.entries FOR EACH ROW EXECUTE FUNCTION hoopcheck_arena_personal.guard_insert();

CREATE FUNCTION public.request_native2_arena_personal_checkin(p_attended_on date,p_game_label text,p_venue_label text,p_consent boolean)
 RETURNS uuid LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $f$
DECLARE v_id uuid; g text:=pg_catalog.btrim(coalesce(p_game_label,'')); v text:=pg_catalog.btrim(coalesce(p_venue_label,''));
BEGIN
 IF p_consent IS DISTINCT FROM true OR p_attended_on IS NULL OR pg_catalog.char_length(g)>120 OR pg_catalog.char_length(v)>120 OR g ~ '[[:cntrl:]]' OR v ~ '[[:cntrl:]]' THEN RAISE EXCEPTION 'Invalid personal check-in' USING ERRCODE='22023'; END IF;
 INSERT INTO hoopcheck_arena_personal.entries(attended_on,game_label,venue_label,consent) VALUES(p_attended_on,g,v,true)
 ON CONFLICT DO NOTHING RETURNING id INTO v_id;
 IF v_id IS NULL THEN
 SELECT id INTO v_id FROM hoopcheck_arena_personal.entries WHERE owner_id=auth.uid() AND attended_on=p_attended_on AND pg_catalog.lower(game_label)=pg_catalog.lower(g) AND pg_catalog.lower(venue_label)=pg_catalog.lower(v);
 END IF;
 RETURN v_id;
END $f$;
REVOKE ALL ON FUNCTION public.request_native2_arena_personal_checkin(date,text,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.request_native2_arena_personal_checkin(date,text,text,boolean) TO authenticated;
CREATE FUNCTION public.list_native2_arena_personal_checkins()
 RETURNS TABLE(id uuid,attended_on date,game_label text,venue_label text,recorded_at timestamptz)
 LANGUAGE sql SECURITY INVOKER SET search_path='' AS $f$
 SELECT e.id,e.attended_on,e.game_label,e.venue_label,e.recorded_at
 FROM hoopcheck_arena_personal.entries e WHERE e.owner_id=auth.uid()
 ORDER BY e.recorded_at DESC,e.id LIMIT 50
$f$;
REVOKE ALL ON FUNCTION public.list_native2_arena_personal_checkins() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.list_native2_arena_personal_checkins() TO authenticated;

-- Keep only a bounded rolling set of abuse-control timestamps, separate from
-- journal content. Deleting a journal entry does not reset the daily quota.
-- No client/service role can read or manipulate these receipts.
CREATE TABLE hoopcheck_arena_personal.quota_receipts(
 owner_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 recent timestamptz[] NOT NULL CHECK(pg_catalog.cardinality(recent) BETWEEN 1 AND 12)
);
ALTER TABLE hoopcheck_arena_personal.quota_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_arena_personal.quota_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_arena_personal.quota_receipts FROM PUBLIC,anon,authenticated,service_role;
-- A private, non-client-callable trigger is the only privileged write path.
-- It records timestamps only after an actual insert, never after a duplicate.
CREATE FUNCTION hoopcheck_arena_personal.record_quota() RETURNS trigger
 LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $quota$
DECLARE stamps timestamptz[];
BEGIN
 IF TG_OP<>'INSERT' OR TG_TABLE_SCHEMA<>'hoopcheck_arena_personal' OR TG_TABLE_NAME<>'entries'
 OR auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM NEW.owner_id
 OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated'
 OR hoopcheck_deletion_private.active_caller_session() IS DISTINCT FROM true
 OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Personal check-in unavailable' USING ERRCODE='42501'; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(NEW.owner_id::text,17001));
 SELECT q.recent INTO stamps FROM hoopcheck_arena_personal.quota_receipts q WHERE q.owner_id=NEW.owner_id;
 SELECT coalesce(pg_catalog.array_agg(stamp ORDER BY stamp),ARRAY[]::timestamptz[]) INTO stamps
 FROM pg_catalog.unnest(coalesce(stamps,ARRAY[]::timestamptz[])) AS s(stamp)
 WHERE stamp>=NEW.recorded_at-interval '24 hours';
 IF pg_catalog.cardinality(stamps)>=12 THEN RAISE EXCEPTION 'Personal check-in rate limited' USING ERRCODE='54000'; END IF;
 INSERT INTO hoopcheck_arena_personal.quota_receipts(owner_id,recent)
 VALUES(NEW.owner_id,pg_catalog.array_append(stamps,NEW.recorded_at))
 ON CONFLICT(owner_id) DO UPDATE SET recent=EXCLUDED.recent;
 RETURN NEW;
END $quota$;
REVOKE ALL ON FUNCTION hoopcheck_arena_personal.record_quota() FROM PUBLIC,anon,authenticated,service_role;
CREATE TRIGGER arena_personal_quota AFTER INSERT ON hoopcheck_arena_personal.entries FOR EACH ROW EXECUTE FUNCTION hoopcheck_arena_personal.record_quota();

-- The account holder can erase their own journal record even when submissions
-- are disabled or membership has lapsed. Previously shared posts are separate.
GRANT DELETE ON hoopcheck_arena_personal.entries TO authenticated;
CREATE POLICY arena_personal_owner_delete ON hoopcheck_arena_personal.entries FOR DELETE TO authenticated
 USING (owner_id=(SELECT auth.uid()) AND (SELECT hoopcheck_deletion_private.active_caller_session()) AND (SELECT hoopcheck_security.mfa_satisfied()));
CREATE FUNCTION public.delete_native2_arena_personal_checkin(p_id uuid)
 RETURNS boolean LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $delete$
DECLARE affected integer;
BEGIN
 IF auth.uid() IS NULL OR p_id IS NULL THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(auth.uid()::text,17001));
 IF hoopcheck_deletion_private.active_caller_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true THEN RETURN false; END IF;
 DELETE FROM hoopcheck_arena_personal.entries e WHERE e.id=p_id AND e.owner_id=auth.uid();
 GET DIAGNOSTICS affected=ROW_COUNT;
 RETURN affected=1;
END $delete$;
REVOKE ALL ON FUNCTION public.delete_native2_arena_personal_checkin(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.delete_native2_arena_personal_checkin(uuid) TO authenticated;

-- Cursor-based full export (not the latest-50 history); each page is owner scoped.
CREATE FUNCTION public.export_native2_arena_personal_checkins(p_before_at timestamptz,p_before_id uuid)
 RETURNS TABLE(id uuid,attended_on date,game_label text,venue_label text,recorded_at timestamptz,consent boolean)
 LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $export$
 SELECT e.id,e.attended_on,e.game_label,e.venue_label,e.recorded_at,e.consent
 FROM hoopcheck_arena_personal.entries e
 WHERE e.owner_id=auth.uid()
 AND ((p_before_at IS NULL AND p_before_id IS NULL) OR (p_before_at IS NOT NULL AND p_before_id IS NOT NULL AND (e.recorded_at,e.id)<(p_before_at,p_before_id)))
 ORDER BY e.recorded_at DESC,e.id DESC LIMIT 100
$export$;
REVOKE ALL ON FUNCTION public.export_native2_arena_personal_checkins(timestamptz,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.export_native2_arena_personal_checkins(timestamptz,uuid) TO authenticated;


-- Bounded, operator-only expiry of abuse-control receipts. The journal itself
-- is not touched. Keep the release policy/scheduling decision separate.
CREATE FUNCTION hoopcheck_arena_personal.cleanup_expired_quota_receipts(p_limit integer DEFAULT 500)
 RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path='' AS $cleanup$
DECLARE cutoff timestamptz:=pg_catalog.clock_timestamp()-interval '24 hours'; removed integer;
BEGIN
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 1000 THEN
  RAISE EXCEPTION 'Invalid cleanup batch' USING ERRCODE='22023';
 END IF;
 WITH expired AS (
  SELECT q.owner_id FROM hoopcheck_arena_personal.quota_receipts q
  WHERE cutoff > ALL(q.recent)
  ORDER BY q.owner_id LIMIT p_limit FOR UPDATE SKIP LOCKED
 )
 DELETE FROM hoopcheck_arena_personal.quota_receipts q USING expired e
 WHERE q.owner_id=e.owner_id AND cutoff > ALL(q.recent);
 GET DIAGNOSTICS removed=ROW_COUNT;
 RETURN removed;
END $cleanup$;
REVOKE ALL ON FUNCTION hoopcheck_arena_personal.cleanup_expired_quota_receipts(integer) FROM PUBLIC,anon,authenticated,service_role;
-- No scheduled job or service grant is installed by this review-only candidate.

COMMIT;
-- No canonical fixture reference, verified flag, GPS, badges or social publication.
-- Individual deletion and paged export are available; UI, central privacy integration and retention policy/cleanup scheduling require acceptance.
-- Rollback only on an empty disposable database; never destroy live personal records.
