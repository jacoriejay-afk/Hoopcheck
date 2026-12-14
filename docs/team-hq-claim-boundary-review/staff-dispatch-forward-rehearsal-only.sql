-- Review only; must follow staff foundation in same accepted transaction. Never execute in production as-is.
BEGIN;
SET LOCAL lock_timeout='5s'; SET LOCAL statement_timeout='60s';
CREATE FUNCTION public.team_hq_staff_execute(p_operation jsonb) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $fn$
DECLARE a uuid:=auth.uid(); op text; club uuid; invitation uuid; target uuid; expected text[]; result jsonb;
BEGIN
 IF a IS NULL OR public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true OR NOT EXISTS(SELECT FROM public.profiles p WHERE p.id=a AND p.account_type IN ('coach','manager') AND p.is_adult IS TRUE AND p.moderation_status='normal') OR EXISTS(SELECT FROM public.account_deletion_requests d WHERE d.user_id=a AND d.status IN ('pending','processing','failed','completed')) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF jsonb_typeof(p_operation) IS DISTINCT FROM 'object' OR length(p_operation::text)>2048 THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 op:=p_operation->>'action';
 expected:=CASE op WHEN 'list_clubs' THEN ARRAY['action'] WHEN 'list_staff' THEN ARRAY['action','directory','clubId'] WHEN 'invite' THEN ARRAY['action','directory','clubId','email'] WHEN 'accept' THEN ARRAY['action','invitationId'] WHEN 'revoke' THEN ARRAY['action','directory','clubId','userId'] ELSE NULL END;
 IF expected IS NULL OR NOT (p_operation ?& expected) OR EXISTS(SELECT 1 FROM jsonb_object_keys(p_operation) k(key) WHERE NOT(k.key=ANY(expected))) OR EXISTS(SELECT 1 FROM jsonb_each(p_operation) j WHERE jsonb_typeof(j.value)<>'string') THEN RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023'; END IF;
 IF op='list_clubs' THEN
  SELECT coalesce(jsonb_agg(to_jsonb(q)),'[]'::jsonb) INTO result FROM (SELECT DISTINCT c.entity_id AS "clubId", 'men'::text AS directory FROM public.profile_claim_requests c WHERE c.requester_id=a AND c.entity_type='team' AND c.status='approved' AND public.team_hq_claim_owner(a,c.entity_id) ORDER BY c.entity_id LIMIT 100) q;
  RETURN result;
 END IF;
 IF op='accept' THEN
  invitation:=(p_operation->>'invitationId')::uuid;
  RETURN jsonb_build_object('clubId',public.team_hq_accept_invitation(a,invitation),'directory','men');
 END IF;
 IF p_operation->>'directory' IS DISTINCT FROM 'men' THEN RAISE EXCEPTION 'Unavailable directory' USING ERRCODE='42501'; END IF;
 club:=(p_operation->>'clubId')::uuid;
 IF NOT public.team_hq_claim_owner(a,club) THEN RAISE EXCEPTION 'Unavailable' USING ERRCODE='42501'; END IF;
 IF op='invite' THEN
  IF length(p_operation->>'email')>254 OR (p_operation->>'email') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' THEN RAISE EXCEPTION 'Invalid email' USING ERRCODE='22023'; END IF;
  RETURN jsonb_build_object('invitationId',public.team_hq_create_invitation(a,club,p_operation->>'email'));
 ELSIF op='revoke' THEN
  target:=(p_operation->>'userId')::uuid;
  RETURN to_jsonb(public.team_hq_revoke_manager(a,club,target));
 ELSIF op='list_staff' THEN
  SELECT jsonb_build_object('staff',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT s.user_id AS "userId",s.accepted_at AS "acceptedAt" FROM public.team_hq_staff s WHERE s.club_id=club AND s.revoked_at IS NULL ORDER BY s.accepted_at DESC,s.user_id LIMIT 100) q),'[]'::jsonb),'invitations',coalesce((SELECT jsonb_agg(to_jsonb(q)) FROM (SELECT i.id AS "invitationId",i.invitee_email AS email,i.expires_at AS "expiresAt" FROM public.team_hq_invitations i WHERE i.club_id=club AND i.invited_by=a AND i.revoked_at IS NULL AND i.accepted_at IS NULL AND i.expires_at>now() ORDER BY i.created_at DESC,i.id LIMIT 100) q),'[]'::jsonb)) INTO result;
  RETURN result;
 END IF;
 RAISE EXCEPTION 'Invalid request' USING ERRCODE='22023';
END $fn$;
REVOKE ALL ON FUNCTION public.team_hq_staff_execute(jsonb) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.team_hq_staff_execute(jsonb) TO authenticated;
REVOKE EXECUTE ON FUNCTION public.team_hq_claim_owner(uuid,uuid),public.team_hq_create_invitation(uuid,uuid,text),public.team_hq_accept_invitation(uuid,uuid),public.team_hq_revoke_manager(uuid,uuid,uuid) FROM service_role;

DO $verify$ BEGIN
IF NOT has_function_privilege('authenticated','public.team_hq_staff_execute(jsonb)','EXECUTE') OR has_function_privilege('anon','public.team_hq_staff_execute(jsonb)','EXECUTE') OR has_function_privilege('service_role','public.team_hq_staff_execute(jsonb)','EXECUTE') OR EXISTS(SELECT FROM pg_proc p WHERE p.oid IN ('public.team_hq_claim_owner(uuid,uuid)'::regprocedure,'public.team_hq_create_invitation(uuid,uuid,text)'::regprocedure,'public.team_hq_accept_invitation(uuid,uuid)'::regprocedure,'public.team_hq_revoke_manager(uuid,uuid,uuid)'::regprocedure) AND EXISTS(SELECT FROM (VALUES('authenticated'),('anon'),('service_role'))r(role) WHERE has_function_privilege(r.role,p.oid,'EXECUTE'))) THEN RAISE EXCEPTION 'Dispatcher ACL failure'; END IF;
END $verify$;
ROLLBACK;
