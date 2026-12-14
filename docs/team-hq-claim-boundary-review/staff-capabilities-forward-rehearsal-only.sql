-- Review only: requires combined HQ package, full deletion/abuse and real-schema acceptance. Does not authorize production.
BEGIN; SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s';
DO $guard$ BEGIN
IF current_user<>'postgres' OR to_regclass('public.team_roster_spots') IS NOT NULL OR to_regclass('public.review_official_responses') IS NOT NULL OR to_regprocedure('public.team_hq_can_manage_men(uuid)') IS NOT NULL OR to_regprocedure('public.team_hq_can_respond(text,uuid)') IS NOT NULL OR to_regclass('public.team_hq_staff') IS NULL OR to_regprocedure('public.team_hq_claim_owner(uuid,uuid)') IS NULL OR to_regprocedure('private.hoopfeed_share_sender_unblocked(uuid)') IS NULL OR NOT EXISTS(SELECT FROM pg_attribute WHERE attrelid='public.profile_claim_requests'::regclass AND attname='team_directory' AND NOT attisdropped) THEN RAISE EXCEPTION 'Capability prerequisites missing or changed'; END IF;
END $guard$;
CREATE FUNCTION public.team_hq_can_manage_men(p_club uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated' AND coalesce(auth.jwt()->>'is_anonymous','false')='false' AND NOT (auth.jwt() ? 'client_id')
 AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND EXISTS(SELECT FROM public.profiles p WHERE p.id=auth.uid() AND p.is_adult IS TRUE AND p.account_type IN ('coach','manager') AND p.moderation_status='normal')
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=auth.uid() AND d.status IN ('pending','processing','failed','completed'))
 AND (public.team_hq_claim_owner(auth.uid(),p_club) OR EXISTS(SELECT FROM public.team_hq_staff s WHERE s.club_id=p_club AND s.user_id=auth.uid() AND s.revoked_at IS NULL AND public.team_hq_claim_owner(s.invited_by,p_club)))
$fn$;
REVOKE ALL ON FUNCTION public.team_hq_can_manage_men(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.team_hq_can_manage_men(uuid) TO authenticated;
CREATE FUNCTION public.team_hq_can_respond(p_type text,p_entity uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $fn$
 SELECT CASE WHEN p_type='team' THEN public.team_hq_can_manage_men(p_entity)
 WHEN p_type='coach' THEN auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated' AND coalesce(auth.jwt()->>'is_anonymous','false')='false' AND NOT (auth.jwt() ? 'client_id') AND public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND EXISTS(SELECT FROM public.profiles p WHERE p.id=auth.uid() AND p.is_adult IS TRUE AND p.account_type IN ('coach','manager') AND p.moderation_status='normal')
 AND NOT EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=auth.uid() AND d.status IN ('pending','processing','failed','completed'))
 AND EXISTS(SELECT FROM public.profile_claim_requests c WHERE c.entity_type='coach' AND c.team_directory IS NULL AND c.entity_id=p_entity AND c.requester_id=auth.uid() AND c.status='approved')
 ELSE false END
$fn$;
REVOKE ALL ON FUNCTION public.team_hq_can_respond(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.team_hq_can_respond(text,uuid) TO authenticated;
CREATE TABLE public.team_roster_spots (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE RESTRICT,
 created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
 title text NOT NULL CHECK(char_length(btrim(title)) BETWEEN 3 AND 160),
 description text CHECK(char_length(description)<=2000),
 season text CHECK(char_length(season)<=80),
 status text NOT NULL DEFAULT 'open' CHECK(status IN ('open','closed')),
 expires_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(),
 CHECK(expires_at IS NULL OR expires_at>created_at)
);
CREATE INDEX team_roster_spots_team_status_idx ON public.team_roster_spots(team_id,status,created_at DESC);
ALTER TABLE public.team_roster_spots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.team_roster_spots FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.team_roster_spots FROM PUBLIC,anon,authenticated,service_role;

-- No anonymous access, raw creator identifiers, direct deletes, or client changes
-- to authorship/club identity. Existing canonical session + MFA checks are used.
CREATE POLICY roster_spot_session_gate ON public.team_roster_spots
 AS RESTRICTIVE FOR ALL TO authenticated
 USING (
   (SELECT auth.uid()) IS NOT NULL AND (SELECT auth.jwt()->>'role')='authenticated'
   AND (SELECT coalesce(auth.jwt()->>'is_anonymous','false'))='false'
   AND NOT (SELECT auth.jwt() ? 'client_id')
   AND (SELECT public.confirm_active_account_session()) IS TRUE
   AND (SELECT hoopcheck_security.mfa_satisfied()) IS TRUE
   AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid())
      AND p.is_adult IS TRUE AND p.moderation_status='normal'
      AND p.account_type IN ('player','coach','agent','scout','manager','club_admin'))
 )
 WITH CHECK (
   (SELECT auth.uid()) IS NOT NULL AND (SELECT auth.jwt()->>'role')='authenticated'
   AND (SELECT coalesce(auth.jwt()->>'is_anonymous','false'))='false'
   AND NOT (SELECT auth.jwt() ? 'client_id')
   AND (SELECT public.confirm_active_account_session()) IS TRUE
   AND (SELECT hoopcheck_security.mfa_satisfied()) IS TRUE
   AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=(SELECT auth.uid())
      AND p.is_adult IS TRUE AND p.moderation_status='normal'
      AND p.account_type IN ('coach','manager','club_admin'))
 );
-- Reuse the deployed caller-bound bilateral block check. The listing's hidden
-- creator is supplied by the row, never by the client; no raw block rows or
-- creator identifiers need to become readable for this policy.
CREATE POLICY roster_spot_read ON public.team_roster_spots FOR SELECT TO authenticated
 USING (status='open' AND (expires_at IS NULL OR expires_at>now())
   AND private.hoopfeed_share_sender_unblocked(created_by)
   AND EXISTS(SELECT 1 FROM public.teams t WHERE t.id=team_roster_spots.team_id AND t.active IS TRUE));
CREATE POLICY roster_spot_owner_read ON public.team_roster_spots FOR SELECT TO authenticated
 USING (created_by=(SELECT auth.uid()) AND public.team_hq_can_manage_men(team_roster_spots.team_id));
CREATE POLICY roster_spot_publish ON public.team_roster_spots FOR INSERT TO authenticated
 WITH CHECK (created_by=(SELECT auth.uid()) AND status='open'
   AND (expires_at IS NULL OR expires_at>now())
   AND EXISTS(SELECT 1 FROM public.teams t WHERE t.id=team_roster_spots.team_id AND t.active IS TRUE)
   AND public.team_hq_can_manage_men(team_roster_spots.team_id));
CREATE POLICY roster_spot_close ON public.team_roster_spots FOR UPDATE TO authenticated
 USING (created_by=(SELECT auth.uid()) AND status='open'
   AND public.team_hq_can_manage_men(team_roster_spots.team_id))
 WITH CHECK (created_by=(SELECT auth.uid()) AND status='closed'
   AND public.team_hq_can_manage_men(team_roster_spots.team_id));
GRANT SELECT(id,team_id,title,description,season,status,expires_at,created_at),
 INSERT(team_id,created_by,title,description,season,status,expires_at),UPDATE(status)
 ON public.team_roster_spots TO authenticated;
-- No historical job backfill, notification trigger, automatic expiry or deletion.
-- The RESTRICT FKs intentionally require accepted account-deletion reconciliation
-- before release. Club-listed openings are not independently verified job offers.

CREATE TABLE public.review_official_responses(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),review_id uuid NOT NULL UNIQUE REFERENCES public.reviews(id) ON DELETE CASCADE,
 entity_type text NOT NULL CHECK(entity_type IN ('team','coach')),entity_id uuid NOT NULL,
 responder_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 body text NOT NULL CHECK(char_length(btrim(body)) BETWEEN 1 AND 2000),created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.review_official_responses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.review_official_responses FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.review_official_responses FROM PUBLIC,anon,authenticated,service_role;
-- The invoker's actual review RLS remains the authority for reading/replying.
CREATE POLICY response_read ON public.review_official_responses FOR SELECT TO authenticated USING(
 public.confirm_active_account_session() IS TRUE AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND private.hoopfeed_share_sender_unblocked(responder_id)
 AND EXISTS(SELECT FROM public.reviews r WHERE r.id=review_official_responses.review_id AND r.status='approved'
 AND ((review_official_responses.entity_type='team' AND r.team_id=review_official_responses.entity_id)
 OR (review_official_responses.entity_type='coach' AND r.coach_id=review_official_responses.entity_id))));
CREATE POLICY response_insert ON public.review_official_responses FOR INSERT TO authenticated WITH CHECK(
 responder_id=auth.uid() AND public.team_hq_can_respond(entity_type,entity_id) IS TRUE
 AND EXISTS(SELECT FROM public.reviews r WHERE r.id=review_official_responses.review_id AND r.status='approved'
 AND ((review_official_responses.entity_type='team' AND r.team_id=review_official_responses.entity_id)
 OR (review_official_responses.entity_type='coach' AND r.coach_id=review_official_responses.entity_id))));
GRANT SELECT(id,review_id,body,created_at),INSERT(review_id,entity_type,entity_id,responder_id,body) ON public.review_official_responses TO authenticated;
ROLLBACK;
