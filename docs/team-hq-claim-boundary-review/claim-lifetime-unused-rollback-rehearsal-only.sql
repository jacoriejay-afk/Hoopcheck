-- Review only; unused rollback only. After real usage keep revocations.
BEGIN;
DROP TRIGGER team_hq_revoke_departed_claim ON public.profile_claim_requests;
DROP TRIGGER team_hq_claim_lifetime_fence ON public.profile_claim_requests;
DROP FUNCTION public.team_hq_revoke_departed_claim();
DROP FUNCTION public.team_hq_claim_lifetime_fence();
ROLLBACK;
