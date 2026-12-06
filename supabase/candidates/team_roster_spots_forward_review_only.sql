-- REVIEW ONLY. Stage in a disposable actual-schema restore, then roll back.
-- Never replay the mixed historical migration or activate the feature from this file.
DO $guard$ BEGIN
 IF to_regclass('public.team_roster_spots') IS NOT NULL
 OR to_regclass('public.teams') IS NULL OR to_regclass('public.profiles') IS NULL
 OR to_regclass('public.profile_claim_requests') IS NULL
 OR to_regprocedure('public.confirm_active_account_session()') IS NULL
 OR to_regprocedure('hoopcheck_security.mfa_satisfied()') IS NULL
 OR NOT EXISTS (SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('private.hoopfeed_share_sender_unblocked(uuid)')
   AND p.prosecdef AND p.provolatile='s' AND p.prorettype='boolean'::regtype
   AND pg_catalog.regexp_replace(p.prosrc,'[[:space:]]+','','g')=pg_catalog.regexp_replace($block_guard$
  SELECT (SELECT auth.uid()) IS NOT NULL
    AND p_sender_id IS NOT NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.user_blocks b
      WHERE (b.blocker_id = (SELECT auth.uid()) AND b.blocked_id = p_sender_id)
         OR (b.blocker_id = p_sender_id AND b.blocked_id = (SELECT auth.uid()))
    );
$block_guard$,'[[:space:]]+','','g')
   AND has_function_privilege('authenticated',p.oid,'EXECUTE')
   AND NOT has_function_privilege('anon',p.oid,'EXECUTE'))
 THEN RAISE EXCEPTION 'Roster board baseline mismatch'; END IF;
END $guard$;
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
 USING (created_by=(SELECT auth.uid()) AND EXISTS(SELECT 1 FROM public.profile_claim_requests c
  WHERE c.entity_type='team' AND c.entity_id=team_roster_spots.team_id AND c.requester_id=(SELECT auth.uid()) AND c.status='approved'));
CREATE POLICY roster_spot_publish ON public.team_roster_spots FOR INSERT TO authenticated
 WITH CHECK (created_by=(SELECT auth.uid()) AND status='open'
   AND (expires_at IS NULL OR expires_at>now())
   AND EXISTS(SELECT 1 FROM public.teams t WHERE t.id=team_roster_spots.team_id AND t.active IS TRUE)
   AND EXISTS(SELECT 1 FROM public.profile_claim_requests c WHERE c.entity_type='team'
     AND c.entity_id=team_roster_spots.team_id AND c.requester_id=(SELECT auth.uid()) AND c.status='approved'));
CREATE POLICY roster_spot_close ON public.team_roster_spots FOR UPDATE TO authenticated
 USING (created_by=(SELECT auth.uid()) AND status='open'
   AND EXISTS(SELECT 1 FROM public.profile_claim_requests c WHERE c.entity_type='team'
     AND c.entity_id=team_roster_spots.team_id AND c.requester_id=(SELECT auth.uid()) AND c.status='approved'))
 WITH CHECK (created_by=(SELECT auth.uid()) AND status='closed'
   AND EXISTS(SELECT 1 FROM public.profile_claim_requests c WHERE c.entity_type='team'
     AND c.entity_id=team_roster_spots.team_id AND c.requester_id=(SELECT auth.uid()) AND c.status='approved'));
GRANT SELECT(id,team_id,title,description,season,status,expires_at,created_at),
 INSERT(team_id,created_by,title,description,season,status,expires_at),UPDATE(status)
 ON public.team_roster_spots TO authenticated;
-- No historical job backfill, notification trigger, automatic expiry or deletion.
-- The RESTRICT FKs intentionally require accepted account-deletion reconciliation
-- before release. Club-listed openings are not independently verified job offers.
