-- Review only. Retains collected records for the existing data-rights flow.
BEGIN;
UPDATE hoopcheck_premium_badges.rollout SET verified_export_and_erasure=false WHERE singleton;
REVOKE EXECUTE ON FUNCTION public.profile_premium_badges(), public.set_profile_premium_badge(text,text), public.get_public_premium_badge(uuid) FROM authenticated;
COMMIT;
