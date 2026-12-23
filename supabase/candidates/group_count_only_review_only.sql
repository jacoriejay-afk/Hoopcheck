-- Read-only aggregate candidate. No timestamp capture, no per-owner metadata.
-- Both independent gates default OFF; no client grant until reviewed acceptance.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='12s';
DO $guard$
BEGIN
 IF (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_group_access.active()')) IS DISTINCT FROM '5d3c35d56b5c6bcbb5daa19b37d58d66'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_group_access.bilateral_block(uuid,uuid)')) IS DISTINCT FROM '1b7117df69e6d95503e651b4081c39f4'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_group_access.see_space(uuid)')) IS DISTINCT FROM '942edfab8e2db9a73c3add161f61d63e'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_group_access.enabled()')) IS DISTINCT FROM '182e6a3ce0fae6f4b2559656c79aef59'
 OR (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_deletion_private.active_caller_session()')) IS DISTINCT FROM '1361ba8ef698c8941d96aafaa067a4e0'
 OR to_regclass('hoopcheck_deletion_private.frozen_accounts') IS NULL
 OR to_regclass('hoopcheck_group_access.bans') IS NULL
 OR to_regclass('hoopcheck_group_access.member_activity_tracking') IS NOT NULL
 OR to_regclass('hoopcheck_group_access.member_activity_config') IS NOT NULL
 OR to_regprocedure('public.hoop_group_member_activity(uuid,text)') IS NOT NULL
 OR has_column_privilege('anon','public.team_fan_group_members','joined_at','INSERT')
 OR has_column_privilege('authenticated','public.team_fan_group_members','joined_at','INSERT')
 OR has_column_privilege('anon','public.team_fan_group_members','joined_at','UPDATE')
 OR has_column_privilege('authenticated','public.team_fan_group_members','joined_at','UPDATE')
 OR (SELECT column_default FROM information_schema.columns WHERE table_schema='public' AND table_name='team_fan_group_members' AND column_name='joined_at') IS DISTINCT FROM 'now()'
 THEN RAISE EXCEPTION 'Group aggregate contract changed'; END IF;
 IF NOT EXISTS(SELECT FROM pg_class WHERE oid='public.hoop_group_members'::regclass AND relrowsecurity)
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.team_fan_group_members'::regclass AND relrowsecurity)
 THEN RAISE EXCEPTION 'Group membership RLS unavailable'; END IF;
END $guard$;
CREATE TABLE hoopcheck_group_access.member_aggregate_config (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 community_count_enabled boolean NOT NULL DEFAULT false,
 fan_recent_enabled boolean NOT NULL DEFAULT false
);
INSERT INTO hoopcheck_group_access.member_aggregate_config VALUES(true,false,false);
ALTER TABLE hoopcheck_group_access.member_aggregate_config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_group_access.member_aggregate_config FROM PUBLIC,anon,authenticated,service_role;
CREATE FUNCTION public.hoop_group_member_activity(p_group uuid,p_kind text)
RETURNS TABLE(member_count bigint,recent_members bigint,coverage text) LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $f$
DECLARE uid uuid:=auth.uid(); community_on boolean; fan_on boolean;
BEGIN
 IF p_group IS NULL OR uid IS NULL OR NOT hoopcheck_group_access.active() THEN
 RAISE EXCEPTION 'Group activity unavailable' USING ERRCODE='42501'; END IF;
 SELECT community_count_enabled,fan_recent_enabled INTO community_on,fan_on FROM hoopcheck_group_access.member_aggregate_config WHERE singleton;
 IF p_kind='community' AND community_on IS TRUE AND hoopcheck_group_access.see_space(p_group)
 AND EXISTS(SELECT FROM public.hoop_group_members m JOIN public.hoop_group_spaces s ON s.id=m.space_id WHERE m.space_id=p_group AND m.user_id=uid
  AND (s.visibility='public' OR (s.visibility='private' AND hoopcheck_group_access.enabled())))
 AND NOT EXISTS(SELECT FROM hoopcheck_group_access.bans b WHERE b.space_id=p_group AND b.user_id=uid) THEN
 -- NEVER consult client-writable community joined_at; no capture, no inferred zero.
 RETURN QUERY SELECT count(*),NULL::bigint,'unavailable'::text
 FROM public.hoop_group_members m JOIN public.profiles pr ON pr.id=m.user_id
 WHERE m.space_id=p_group AND NOT hoopcheck_group_access.bilateral_block(uid,m.user_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=m.user_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_group_access.bans b WHERE b.space_id=p_group AND b.user_id=m.user_id);
 ELSIF p_kind='fan' AND fan_on IS TRUE
 AND EXISTS(SELECT FROM public.team_fan_group_members m JOIN public.profiles pr ON pr.id=m.user_id AND pr.account_type='fan' WHERE m.team_id=p_group AND m.user_id=uid)
 AND EXISTS(SELECT FROM public.team_fan_groups g WHERE g.team_id=p_group) THEN
 -- Server-only accepted membership creation; no requests/peers or identity/timestamp projection.
 RETURN QUERY SELECT count(*),count(*) FILTER(WHERE m.joined_at>=now()-interval '7 days' AND m.joined_at<=now()),'seven_days'::text
 FROM public.team_fan_group_members m JOIN public.profiles pr ON pr.id=m.user_id AND pr.account_type='fan'
 WHERE m.team_id=p_group AND NOT hoopcheck_group_access.bilateral_block(uid,m.user_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=m.user_id);
 ELSE RAISE EXCEPTION 'Group activity unavailable' USING ERRCODE='42501'; END IF;
END $f$;
REVOKE ALL ON FUNCTION public.hoop_group_member_activity(uuid,text) FROM PUBLIC,anon,authenticated,service_role;
-- A future reviewed narrow authenticated-only grant and independent gate enablement
-- must follow exact isolated accepted-member vs outsider/blocked/frozen/ban acceptance.
-- V4 forward-only collection is a separate successor not applied atop this create script.
ROLLBACK;
