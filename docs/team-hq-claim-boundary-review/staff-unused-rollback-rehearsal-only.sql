-- Unused foundation rollback only. Never delete real invitations/audit/staff.
BEGIN;
DO $unused$ BEGIN IF EXISTS(SELECT FROM public.team_hq_staff) OR EXISTS(SELECT FROM public.team_hq_invitations) OR EXISTS(SELECT FROM public.team_hq_audit) THEN RAISE EXCEPTION 'Staff data exists; preserve and contain instead'; END IF; END $unused$;
DROP FUNCTION public.team_hq_revoke_manager(uuid,uuid,uuid); DROP FUNCTION public.team_hq_accept_invitation(uuid,uuid); DROP FUNCTION public.team_hq_create_invitation(uuid,uuid,text); DROP FUNCTION public.team_hq_claim_owner(uuid,uuid); DROP TABLE public.team_hq_audit; DROP TABLE public.team_hq_invitations; DROP TABLE public.team_hq_staff; DROP INDEX public.profile_claim_one_approved_team_owner_idx;
ROLLBACK;
