-- ISOLATED REVIEW ONLY. Add to migration sequence only after export/erasure
-- inventory, approved evidence-source policy, and reviewer UI acceptance.
BEGIN;
CREATE SCHEMA hoopcheck_achievement_private;
REVOKE ALL ON SCHEMA hoopcheck_achievement_private FROM PUBLIC,anon,authenticated,service_role;
-- Installing the candidate does not expose its RPCs operationally.
CREATE TABLE hoopcheck_achievement_private.release_gate(
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_achievement_private.release_gate(singleton) VALUES(true);
ALTER TABLE hoopcheck_achievement_private.release_gate ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_achievement_private.release_gate FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_achievement_private.caller_allowed() RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT public.confirm_active_account_session() IS TRUE
 AND hoopcheck_security.mfa_satisfied() IS TRUE
 AND EXISTS(SELECT FROM hoopcheck_achievement_private.release_gate WHERE singleton AND enabled)
$$;
REVOKE ALL ON FUNCTION hoopcheck_achievement_private.caller_allowed() FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_achievement_private.claims(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind IN ('award','honor','championship','milestone')),
  title text NOT NULL CHECK(length(btrim(title)) BETWEEN 1 AND 100),
  awarding_body text NOT NULL CHECK(length(btrim(awarding_body)) BETWEEN 1 AND 100),
  awarded_on date NOT NULL,
  evidence_url text NOT NULL CHECK(length(evidence_url)<=500 AND evidence_url ~ '^https://[A-Za-z0-9.-]+(/|$)'),
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected','withdrawn')),
  created_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at timestamptz,
  review_note text,
  CHECK(review_note IS NULL OR length(review_note)<=500)
);
ALTER TABLE hoopcheck_achievement_private.claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_achievement_private.claims FROM PUBLIC,anon,authenticated,service_role;
CREATE UNIQUE INDEX player_achievement_open_item ON hoopcheck_achievement_private.claims
 (player_id,kind,lower(title),lower(awarding_body),awarded_on) WHERE status IN ('pending','approved');
CREATE INDEX player_achievement_visible ON hoopcheck_achievement_private.claims(player_id,awarded_on DESC,id) WHERE status='approved';

-- A claim is evidence for review, not a public assertion. Preserve the exact
-- submitted labels; corrections withdraw/reject and resubmit for review.
CREATE FUNCTION public.submit_player_achievement(p_kind text,p_title text,p_awarding_body text,p_awarded_on date,p_evidence_url text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid(); claim_id uuid;
BEGIN
  IF actor IS NULL THEN RAISE EXCEPTION 'Player access required' USING ERRCODE='42501'; END IF;
  -- Same lock and order as account deletion: prevent new evidence after freeze.
  PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,17001));
  IF hoopcheck_achievement_private.caller_allowed() IS DISTINCT FROM true OR
    NOT EXISTS(SELECT FROM public.profiles WHERE id=actor AND account_type='player' AND moderation_status='normal')
  THEN RAISE EXCEPTION 'Player access required' USING ERRCODE='42501'; END IF;
  IF p_awarded_on IS NULL OR p_awarded_on NOT BETWEEN DATE '1900-01-01' AND current_date
    OR p_evidence_url IS NULL OR p_evidence_url !~ '^https://[A-Za-z0-9.-]+(/|$)'
    OR p_evidence_url ~ '[[:space:][:cntrl:]]'
    OR p_title ~ '[[:cntrl:]]' OR p_awarding_body ~ '[[:cntrl:]]'
  THEN RAISE EXCEPTION 'Invalid achievement evidence' USING ERRCODE='22023'; END IF;
  -- The deletion fence already serializes the owner's pending quota check.
  IF (SELECT count(*) FROM hoopcheck_achievement_private.claims WHERE player_id=actor AND status='pending')>=10
  THEN RAISE EXCEPTION 'Too many pending claims' USING ERRCODE='22023'; END IF;
  INSERT INTO hoopcheck_achievement_private.claims(player_id,kind,title,awarding_body,awarded_on,evidence_url)
  VALUES(actor,p_kind,btrim(p_title),btrim(p_awarding_body),p_awarded_on,p_evidence_url) RETURNING id INTO claim_id;
  RETURN claim_id;
END $$;

CREATE FUNCTION public.list_my_player_achievements(p_after uuid DEFAULT NULL)
RETURNS TABLE(id uuid,kind text,title text,awarding_body text,awarded_on date,evidence_url text,status text,review_note text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT c.id,c.kind,c.title,c.awarding_body,c.awarded_on,c.evidence_url,c.status,c.review_note
 FROM hoopcheck_achievement_private.claims c
 WHERE c.player_id=auth.uid() AND hoopcheck_achievement_private.caller_allowed() IS TRUE AND (p_after IS NULL OR c.id>p_after)
 ORDER BY c.id LIMIT 50
$$;

CREATE FUNCTION public.withdraw_my_player_achievement(p_claim uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE actor uuid:=auth.uid();
BEGIN
 IF actor IS NULL THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(actor::text,17001));
 IF hoopcheck_achievement_private.caller_allowed() IS DISTINCT FROM true THEN RETURN false; END IF;
 UPDATE hoopcheck_achievement_private.claims SET status='withdrawn'
 WHERE id=p_claim AND player_id=actor AND status IN ('pending','approved');
 RETURN FOUND;
END
$$;

CREATE FUNCTION public.list_player_achievement_review_queue(p_after uuid DEFAULT NULL)
RETURNS TABLE(id uuid,player_id uuid,kind text,title text,awarding_body text,awarded_on date,evidence_url text)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF hoopcheck_achievement_private.caller_allowed() IS DISTINCT FROM true OR hoopcheck_security.is_approved_owner() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM public.admin_roles r WHERE r.user_id=auth.uid() AND lower(btrim(r.role))='admin')
 THEN RAISE EXCEPTION 'Approved reviewer required' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT c.id,c.player_id,c.kind,c.title,c.awarding_body,c.awarded_on,c.evidence_url
 FROM hoopcheck_achievement_private.claims c
 WHERE c.status='pending' AND c.player_id<>auth.uid() AND (p_after IS NULL OR c.id>p_after)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=c.player_id)
 AND EXISTS(SELECT FROM public.profiles p WHERE p.id=c.player_id AND p.account_type='player' AND p.moderation_status='normal')
 ORDER BY c.id LIMIT 50;
END
$$;

CREATE FUNCTION public.moderate_player_achievement(p_claim uuid,p_approve boolean,p_review_note text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE subject_id uuid;
BEGIN
 IF hoopcheck_achievement_private.caller_allowed() IS DISTINCT FROM true OR hoopcheck_security.is_approved_owner() IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM public.admin_roles r WHERE r.user_id=auth.uid() AND lower(btrim(r.role))='admin')
 THEN RAISE EXCEPTION 'Approved reviewer required' USING ERRCODE='42501'; END IF;
 IF p_approve IS NULL OR length(btrim(coalesce(p_review_note,''))) NOT BETWEEN 1 AND 500
 THEN RAISE EXCEPTION 'Review evidence decision required' USING ERRCODE='22023'; END IF;
 SELECT player_id INTO subject_id FROM hoopcheck_achievement_private.claims WHERE id=p_claim AND status='pending';
 IF subject_id IS NULL OR subject_id=auth.uid() THEN RETURN false; END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(subject_id::text,17001));
 IF hoopcheck_achievement_private.caller_allowed() IS DISTINCT FROM true
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=subject_id) THEN RETURN false; END IF;
 UPDATE hoopcheck_achievement_private.claims
 SET status=CASE WHEN p_approve THEN 'approved' ELSE 'rejected' END,
 reviewed_by=auth.uid(),reviewed_at=now(),review_note=btrim(p_review_note)
 WHERE id=p_claim AND player_id=subject_id AND status='pending'
 AND EXISTS(SELECT FROM public.profiles p WHERE p.id=player_id AND p.account_type='player' AND p.moderation_status='normal');
 RETURN FOUND;
END $$;

CREATE FUNCTION public.read_published_player_achievements(p_player uuid)
RETURNS TABLE(id uuid,kind text,title text,awarding_body text,awarded_on date)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT c.id,c.kind,c.title,c.awarding_body,c.awarded_on FROM hoopcheck_achievement_private.claims c
 JOIN public.profiles author ON author.id=c.player_id AND author.account_type='player' AND author.moderation_status='normal'
 JOIN public.profiles viewer ON viewer.id=auth.uid() AND viewer.account_type<>'fan'
 WHERE c.player_id=p_player AND c.status='approved' AND hoopcheck_achievement_private.caller_allowed() IS TRUE
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=c.player_id) AND (
  author.id=viewer.id OR (
   (author.profile_visibility='public' OR (author.profile_visibility='players_only' AND viewer.account_type='player'))
   AND (viewer.account_type<>'player' OR EXISTS(SELECT FROM public.player_contact_requests c WHERE c.player_id=author.id AND c.requester_id=viewer.id AND c.status='accepted'))
   AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE (b.blocker_id=viewer.id AND b.blocked_id=author.id) OR (b.blocker_id=author.id AND b.blocked_id=viewer.id))
  )
 )
 ORDER BY c.awarded_on DESC,c.id LIMIT 25
$$;

REVOKE ALL ON FUNCTION public.submit_player_achievement(text,text,text,date,text),public.list_my_player_achievements(uuid),
public.withdraw_my_player_achievement(uuid),public.list_player_achievement_review_queue(uuid),
public.moderate_player_achievement(uuid,boolean,text),public.read_published_player_achievements(uuid) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.submit_player_achievement(text,text,text,date,text),public.list_my_player_achievements(uuid),
public.withdraw_my_player_achievement(uuid),public.list_player_achievement_review_queue(uuid),
public.moderate_player_achievement(uuid,boolean,text),public.read_published_player_achievements(uuid) TO authenticated;
COMMIT;
