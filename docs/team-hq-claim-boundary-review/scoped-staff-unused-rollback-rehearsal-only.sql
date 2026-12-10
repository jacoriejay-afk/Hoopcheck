-- Unused candidate rollback on an isolated copy only. Rehearse with no application traffic.
BEGIN;
SET LOCAL lock_timeout='5s';
DO $$ BEGIN IF current_database()<>'hoopcheck_scoped_staff_fixture' OR inet_server_addr() IS NOT NULL THEN RAISE EXCEPTION 'Isolated Unix-socket fixture only'; END IF; END $$;
LOCK TABLE private.team_hq_scoped_invitations, private.team_hq_scoped_grants, private.team_hq_scoped_roster_openings, private.team_hq_scoped_review_replies, private.team_hq_scoped_moderation_log IN ACCESS EXCLUSIVE MODE;
DO $$ BEGIN IF EXISTS(SELECT FROM private.team_hq_scoped_invitations) OR
 EXISTS(SELECT FROM private.team_hq_scoped_grants) OR
 EXISTS(SELECT FROM private.team_hq_scoped_roster_openings) OR
 EXISTS(SELECT FROM private.team_hq_scoped_review_replies) OR
 EXISTS(SELECT FROM private.team_hq_scoped_moderation_log) THEN RAISE EXCEPTION 'Candidate contains data; preserve it and contain access'; END IF; END $$;
DROP TRIGGER team_hq_forget_invitee ON auth.users;
DROP TRIGGER team_hq_scoped_claim_departed ON public.profile_claim_requests;
DROP TRIGGER team_hq_scoped_roster_claim_departed ON public.profile_claim_requests;
DROP TRIGGER team_hq_scoped_reply_claim_departed ON public.profile_claim_requests;
DROP FUNCTION public.team_hq_review_reply(text,uuid,uuid);
DROP FUNCTION private.team_hq_scoped_reply_published(text,uuid,uuid);
DROP FUNCTION private.team_hq_scoped_reply_moderate(text,uuid,uuid,text);
DROP FUNCTION public.team_hq_can_manage(text,uuid);
DROP FUNCTION private.team_hq_scoped_can_manage(text,uuid);
DROP FUNCTION public.team_hq_roster_openings(text,uuid);
DROP FUNCTION private.team_hq_scoped_roster_list_public(text,uuid);
DROP FUNCTION private.team_hq_scoped_roster_set_expiry(text,uuid,uuid,timestamptz);
DROP FUNCTION public.team_hq_moderate_group_post(uuid,uuid,text);
DROP FUNCTION private.team_hq_group_post_authorized(uuid,uuid,text);
DROP FUNCTION private.team_hq_scoped_reply_authorized(text,uuid,uuid,text);
DROP FUNCTION public.team_hq_scoped_reply(text,uuid,uuid,text);
DROP FUNCTION public.team_hq_scoped_staff_execute(jsonb);
DROP FUNCTION private.team_hq_scoped_staff_authorized(jsonb);
DROP FUNCTION private.team_hq_scoped_moderate_post(text,uuid,uuid,text);
DROP FUNCTION private.team_hq_scoped_reply_claim_departed();
DROP FUNCTION private.team_hq_scoped_reply_submit(text,uuid,uuid,text);
DROP FUNCTION private.team_hq_scoped_roster_claim_departed();
DROP FUNCTION private.team_hq_scoped_roster_list(text,uuid);
DROP FUNCTION private.team_hq_scoped_roster_close(text,uuid,uuid);
DROP FUNCTION private.team_hq_scoped_roster_create(text,uuid,text,text,text);
DROP FUNCTION private.team_hq_scoped_execute(jsonb);
DROP FUNCTION private.team_hq_scoped_lock_grant(text,uuid);
DROP FUNCTION private.team_hq_scoped_claim_departed();
DROP FUNCTION private.team_hq_scoped_revoke(text,uuid,uuid);
DROP FUNCTION private.team_hq_scoped_accept(uuid);
DROP FUNCTION private.team_hq_scoped_invite(text,uuid,text);
DROP FUNCTION private.team_hq_scoped_owner(text,uuid,uuid);
DROP FUNCTION private.team_hq_scoped_actor();
DROP FUNCTION private.team_hq_scoped_eligible(uuid);
DROP FUNCTION private.team_hq_forget_invitee();
DROP TABLE private.team_hq_scoped_moderation_log;
DROP TABLE private.team_hq_scoped_review_replies;
DROP TABLE private.team_hq_scoped_roster_openings;
DROP TABLE private.team_hq_scoped_grants;
DROP TABLE private.team_hq_scoped_invitations;
ROLLBACK;

