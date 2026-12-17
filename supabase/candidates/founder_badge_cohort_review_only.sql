-- Review and rehearse in an isolated database before applying. Not auto-discovered.
BEGIN;

CREATE SCHEMA hoopcheck_founder_private;
REVOKE ALL ON SCHEMA hoopcheck_founder_private FROM PUBLIC, anon, authenticated, service_role;

-- Store only irrevocable membership in the launch cohort, never Auth timestamps.
CREATE TABLE hoopcheck_founder_private.eligible_profiles (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE
);
ALTER TABLE hoopcheck_founder_private.eligible_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_founder_private.eligible_profiles FROM PUBLIC, anon, authenticated, service_role;

INSERT INTO hoopcheck_founder_private.eligible_profiles (user_id)
SELECT u.id
FROM auth.users u
WHERE u.created_at <= TIMESTAMPTZ '2026-12-17 07:04:32+00'
  AND u.is_anonymous IS FALSE
  -- The official HoopCheck brand UUID is not a human signup.
  AND u.id <> '3992200e-fa00-49e1-a651-d9d58e79f46c'::uuid;

-- The private definer reaches only the immutable award and the exact two block
-- directions (ordinary caller RLS cannot read a block made by the other person).
-- The caller receives a boolean; no Auth rows or block details are exposed.
CREATE FUNCTION hoopcheck_founder_private.is_visible(p_profile_id uuid)
RETURNS boolean
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
DECLARE
  viewer uuid := auth.uid();
  target_role text;
  target_visibility text;
  target_status text;
BEGIN
  IF viewer IS NULL OR p_profile_id IS NULL OR
     auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' OR
     COALESCE(auth.jwt()->>'is_anonymous', 'false') <> 'false' OR
     NOT COALESCE(public.confirm_active_account_session(), false) OR
     NOT COALESCE(hoopcheck_security.mfa_satisfied(), false)
  THEN RETURN false; END IF;

  IF NOT EXISTS (SELECT FROM public.profiles p WHERE p.id = viewer
    AND p.moderation_status IN ('normal','warned','flagged'))
  THEN RETURN false; END IF;

  SELECT p.account_type, p.profile_visibility, p.moderation_status
    INTO target_role, target_visibility, target_status
    FROM public.profiles p WHERE p.id = p_profile_id;

  IF NOT FOUND OR target_status IS NULL OR target_status NOT IN ('normal','warned','flagged')
     OR EXISTS (SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id = p_profile_id)
  THEN RETURN false; END IF;

  IF viewer <> p_profile_id THEN
    IF EXISTS (SELECT FROM public.user_blocks b WHERE
      (b.blocker_id = viewer AND b.blocked_id = p_profile_id) OR
      (b.blocker_id = p_profile_id AND b.blocked_id = viewer))
    THEN RETURN false; END IF;

    IF target_role = 'player' THEN
      -- Keep the canonical player detail policy, including its players-only branch.
      IF NOT EXISTS (SELECT FROM public.profiles p WHERE p.id = viewer AND p.account_type
        IN ('player','coach','agent','scout','manager','club_admin'))
        OR NOT EXISTS (SELECT FROM public.get_public_player_profile(p_profile_id) p WHERE p.id = p_profile_id)
      THEN RETURN false; END IF;
    ELSIF target_role = 'fan' THEN
      IF target_visibility IS DISTINCT FROM 'public' THEN RETURN false; END IF;
    ELSE
      -- Other account types already see the badge on their own Account screen;
      -- do not create new public profile surfaces to disclose it.
      RETURN false;
    END IF;
  END IF;

  RETURN EXISTS (
    SELECT FROM hoopcheck_founder_private.eligible_profiles a WHERE a.user_id = p_profile_id
  );
END;
$function$;
REVOKE ALL ON FUNCTION hoopcheck_founder_private.is_visible(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA hoopcheck_founder_private TO authenticated;
GRANT EXECUTE ON FUNCTION hoopcheck_founder_private.is_visible(uuid) TO authenticated;

CREATE FUNCTION public.get_profile_founder_badge(p_profile_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $function$
  SELECT hoopcheck_founder_private.is_visible(p_profile_id);
$function$;
REVOKE ALL ON FUNCTION public.get_profile_founder_badge(uuid) FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_profile_founder_badge(uuid) TO authenticated;

NOTIFY pgrst, 'reload schema';
COMMIT;
