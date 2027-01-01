-- TEST ONLY. Apply only to project oibsppyngtbfaitlxlvl after the protected
-- workflow reviewer gate clears. Replace each @...@ marker from that exact run.
-- The workflow must independently verify the service-role JWT project ref.
-- This permit is single-use and limits every temporary media operation to one
-- deterministic group/message/media tuple and two synthetic participants.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
LOCK TABLE hoopcheck_private_group.media IN SHARE ROW EXCLUSIVE MODE;
LOCK TABLE hoopcheck_private_group.media_switch IN ACCESS EXCLUSIVE MODE;
DO $preflight$
BEGIN
 IF (SELECT count(*) FROM hoopcheck_private_group.media_switch WHERE id=true AND enabled=false) <> 1
    OR EXISTS(SELECT FROM hoopcheck_private_group.media)
    OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopchat-group-private')
    OR to_regprocedure('public.hoopchat_review_private_group_media(uuid,uuid,text,boolean)') IS NULL
    -- Pin the exact isolated-Test function preimage before replacing routines.
    OR NOT EXISTS(SELECT FROM pg_proc AS baseline WHERE baseline.oid=to_regprocedure('hoopchat_reserve_private_group_media(uuid,uuid,uuid,text,integer)') AND md5(baseline.prosrc)='eb13e8712c769e4d75d728753be8cf80' AND pg_get_userbyid(baseline.proowner)='postgres' AND baseline.proacl::text='{postgres=X/postgres,authenticated=X/postgres}' AND baseline.provolatile='v' AND baseline.prosecdef=true AND coalesce(baseline.proconfig,ARRAY[]::text[])=ARRAY['search_path=""']::text[])
    OR NOT EXISTS(SELECT FROM pg_proc AS baseline WHERE baseline.oid=to_regprocedure('hoopchat_may_upload_private_group_media(text,text)') AND md5(baseline.prosrc)='84d8e52ad6bd2501417421b95f9902c3' AND pg_get_userbyid(baseline.proowner)='postgres' AND baseline.proacl::text='{postgres=X/postgres,authenticated=X/postgres}' AND baseline.provolatile='s' AND baseline.prosecdef=true AND coalesce(baseline.proconfig,ARRAY[]::text[])=ARRAY['search_path=""']::text[])
    OR NOT EXISTS(SELECT FROM pg_proc AS baseline WHERE baseline.oid=to_regprocedure('hoopchat_private_group_media_index(uuid,uuid[])') AND md5(baseline.prosrc)='c4ea9c74763ff6008444e863316fe4e6' AND pg_get_userbyid(baseline.proowner)='postgres' AND baseline.proacl::text='{postgres=X/postgres,authenticated=X/postgres}' AND baseline.provolatile='s' AND baseline.prosecdef=true AND coalesce(baseline.proconfig,ARRAY[]::text[])=ARRAY['search_path=""']::text[])
    OR NOT EXISTS(SELECT FROM pg_proc AS baseline WHERE baseline.oid=to_regprocedure('hoopchat_resolve_private_group_media(uuid,uuid)') AND md5(baseline.prosrc)='e3e875e0a8f07b0c8ac2c0b34a712287' AND pg_get_userbyid(baseline.proowner)='postgres' AND baseline.proacl::text='{postgres=X/postgres,authenticated=X/postgres}' AND baseline.provolatile='s' AND baseline.prosecdef=true AND coalesce(baseline.proconfig,ARRAY[]::text[])=ARRAY['search_path=""']::text[])
    OR NOT EXISTS(SELECT FROM pg_proc AS baseline WHERE baseline.oid=to_regprocedure('hoopchat_review_private_group_media(uuid,uuid,text,boolean)') AND md5(baseline.prosrc)='93aced5b39738ca8f3280b546dfd8131' AND pg_get_userbyid(baseline.proowner)='postgres' AND baseline.proacl::text='{postgres=X/postgres,service_role=X/postgres}' AND baseline.provolatile='v' AND baseline.prosecdef=true AND coalesce(baseline.proconfig,ARRAY[]::text[])=ARRAY['search_path=""']::text[])
    OR to_regclass('hoopcheck_private_group.route_test_permit') IS NOT NULL
    OR EXISTS(SELECT FROM auth.sessions WHERE not_after IS NULL OR not_after>clock_timestamp())
    OR EXISTS(SELECT FROM auth.users WHERE email IN
      ('hc-media-route-@RUN_ID@-owner@example.invalid','hc-media-route-@RUN_ID@-outsider@example.invalid'))
    OR EXISTS(SELECT FROM hoopcheck_private_group.groups WHERE name='Route qualification @RUN_ID@')
 THEN RAISE EXCEPTION 'Test baseline or writer clearance changed; staging held'; END IF;
END
$preflight$;

CREATE TABLE hoopcheck_private_group.route_test_permit (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 project_ref text NOT NULL CHECK(project_ref='oibsppyngtbfaitlxlvl'),
 run_id text NOT NULL CHECK(run_id ~ '^[0-9]{1,24}$'),
 head_sha text NOT NULL CHECK(head_sha ~ '^[0-9a-f]{40}$'),
 pr_number integer NOT NULL CHECK(pr_number=2031),
 group_id uuid NOT NULL,
 message_id uuid NOT NULL,
 media_id uuid NOT NULL,
 owner_id uuid,
 outsider_id uuid,
 state text NOT NULL CHECK(state IN ('staged','running','bound','cleaning')),
 staged_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 started_at timestamptz,
 bound_at timestamptz,
 UNIQUE(run_id),
 UNIQUE(group_id),
 UNIQUE(message_id),
 UNIQUE(media_id),
 CHECK(owner_id IS NULL OR owner_id<>outsider_id)
);
ALTER TABLE hoopcheck_private_group.route_test_permit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_private_group.route_test_permit FROM PUBLIC,anon,authenticated,service_role;
INSERT INTO hoopcheck_private_group.route_test_permit
 (singleton,project_ref,run_id,head_sha,pr_number,group_id,message_id,media_id,state,staged_at,expires_at)
VALUES
 (true,'oibsppyngtbfaitlxlvl','@RUN_ID@','@HEAD_SHA@',2031,
  '@GROUP_ID@'::uuid,'@MESSAGE_ID@'::uuid,'@MEDIA_ID@'::uuid,'staged',clock_timestamp(),clock_timestamp()+interval '30 minutes');

ALTER TABLE hoopcheck_private_group.media ADD COLUMN object_version text
 CHECK(object_version IS NULL OR length(object_version) BETWEEN 1 AND 256);

CREATE OR REPLACE FUNCTION public.hoopchat_test_private_group_route_ready(
 p_run_id text,p_head_sha text,p_group_id uuid,p_message_id uuid,p_media_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $function$
 SELECT p_run_id ~ '^[0-9]{1,24}$' AND p_head_sha ~ '^[0-9a-f]{40}$'
  AND EXISTS(SELECT FROM hoopcheck_private_group.route_test_permit AS permit
   WHERE permit.singleton AND permit.project_ref='oibsppyngtbfaitlxlvl'
    AND permit.run_id=p_run_id AND permit.head_sha=p_head_sha AND permit.pr_number=2031
    AND permit.group_id=p_group_id AND permit.message_id=p_message_id AND permit.media_id=p_media_id
    AND permit.state='staged' AND permit.expires_at>clock_timestamp())
  AND EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE id=true AND enabled)
  AND EXISTS(SELECT FROM information_schema.columns WHERE table_schema='hoopcheck_private_group'
   AND table_name='media' AND column_name='object_version')
  AND to_regprocedure('public.hoopchat_private_group_media_object(uuid)') IS NOT NULL
  AND to_regprocedure('public.hoopchat_finalize_private_group_media(uuid,uuid,text,text)') IS NOT NULL
  AND NOT EXISTS(SELECT FROM hoopcheck_private_group.media)
  AND NOT EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopchat-group-private')
  AND NOT EXISTS(SELECT FROM auth.sessions WHERE not_after IS NULL OR not_after>clock_timestamp())
  AND NOT EXISTS(SELECT FROM auth.users WHERE email IN
   ('hc-media-route-'||p_run_id||'-owner@example.invalid','hc-media-route-'||p_run_id||'-outsider@example.invalid'))
  AND NOT EXISTS(SELECT FROM hoopcheck_private_group.groups WHERE name='Route qualification '||p_run_id);
$function$;
REVOKE ALL ON FUNCTION public.hoopchat_test_private_group_route_ready(text,text,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_test_private_group_route_ready(text,text,uuid,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.hoopchat_test_private_group_route_begin(
 p_run_id text,p_head_sha text,p_group_id uuid,p_message_id uuid,p_media_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE v_rows integer;
BEGIN
 UPDATE hoopcheck_private_group.route_test_permit AS permit SET state='running',started_at=clock_timestamp()
 WHERE permit.singleton AND permit.project_ref='oibsppyngtbfaitlxlvl' AND permit.run_id=p_run_id
  AND permit.head_sha=p_head_sha AND permit.pr_number=2031 AND permit.group_id=p_group_id
  AND permit.message_id=p_message_id AND permit.media_id=p_media_id AND permit.state='staged'
  AND permit.expires_at>clock_timestamp()
  AND NOT EXISTS(SELECT FROM auth.sessions AS session
    WHERE session.not_after IS NULL OR session.not_after>clock_timestamp());
 GET DIAGNOSTICS v_rows=ROW_COUNT;
 RETURN v_rows=1;
END
$function$;
REVOKE ALL ON FUNCTION public.hoopchat_test_private_group_route_begin(text,text,uuid,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_test_private_group_route_begin(text,text,uuid,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.hoopchat_test_private_group_route_bind(
 p_run_id text,p_head_sha text,p_owner_id uuid,p_outsider_id uuid)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE v_rows integer; permit hoopcheck_private_group.route_test_permit;
BEGIN
 IF p_owner_id IS NULL OR p_outsider_id IS NULL OR p_owner_id=p_outsider_id THEN RETURN false; END IF;
 SELECT * INTO permit FROM hoopcheck_private_group.route_test_permit AS candidate
 WHERE candidate.singleton AND candidate.run_id=p_run_id AND candidate.head_sha=p_head_sha
  AND candidate.project_ref='oibsppyngtbfaitlxlvl' AND candidate.state='running'
  AND candidate.expires_at>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF NOT EXISTS(SELECT FROM auth.users AS owner_user WHERE owner_user.id=p_owner_id
      AND owner_user.email='hc-media-route-'||p_run_id||'-owner@example.invalid'
      AND owner_user.email_confirmed_at IS NOT NULL AND NOT owner_user.is_anonymous)
    OR NOT EXISTS(SELECT FROM auth.users AS outsider_user WHERE outsider_user.id=p_outsider_id
      AND outsider_user.email='hc-media-route-'||p_run_id||'-outsider@example.invalid'
      AND outsider_user.email_confirmed_at IS NOT NULL AND NOT outsider_user.is_anonymous)
    OR NOT EXISTS(SELECT FROM public.profiles AS owner_profile WHERE owner_profile.id=p_owner_id
      AND owner_profile.profile_visibility='private' AND owner_profile.moderation_status='normal')
    OR NOT EXISTS(SELECT FROM public.profiles AS outsider_profile WHERE outsider_profile.id=p_outsider_id
      AND outsider_profile.profile_visibility='private' AND outsider_profile.moderation_status='normal')
    OR (SELECT count(*) FROM auth.sessions AS session
        WHERE session.not_after IS NULL OR session.not_after>clock_timestamp())<>2
    OR EXISTS(SELECT FROM auth.sessions AS session WHERE
        (session.not_after IS NULL OR session.not_after>clock_timestamp())
        AND session.user_id NOT IN (p_owner_id,p_outsider_id))
    OR EXISTS(SELECT FROM hoopcheck_private_group.groups WHERE id=permit.group_id OR name='Route qualification '||p_run_id)
    OR EXISTS(SELECT FROM hoopcheck_private_group.media)
    OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopchat-group-private')
 THEN RETURN false; END IF;
 UPDATE hoopcheck_private_group.route_test_permit AS target
 SET owner_id=p_owner_id,outsider_id=p_outsider_id,state='bound',bound_at=clock_timestamp()
 WHERE target.singleton AND target.run_id=p_run_id AND target.head_sha=p_head_sha
  AND target.state='running' AND target.expires_at>clock_timestamp();
 GET DIAGNOSTICS v_rows=ROW_COUNT;
 RETURN v_rows=1;
END
$function$;
REVOKE ALL ON FUNCTION public.hoopchat_test_private_group_route_bind(text,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_test_private_group_route_bind(text,text,uuid,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.hoopchat_private_group_media_object(p_media uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $function$
DECLARE result jsonb;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE id=true AND enabled) THEN RETURN NULL; END IF;
 SELECT jsonb_build_object('id',object_row.id,'version',object_row.version) INTO result
 FROM hoopcheck_private_group.media AS media_row
 JOIN hoopcheck_private_group.route_test_permit AS permit ON permit.singleton
  AND permit.state='bound' AND permit.expires_at>clock_timestamp()
  AND permit.media_id=media_row.id AND permit.group_id=media_row.group_id AND permit.owner_id=media_row.owner_id
 JOIN storage.objects AS object_row ON object_row.bucket_id='hoopchat-group-private'
  AND object_row.name=media_row.path AND object_row.owner_id=media_row.owner_id::text
 WHERE media_row.id=p_media AND media_row.state='pending' AND hoopcheck_private_group.eligible(media_row.owner_id)
  AND object_row.archived_at IS NULL AND NOT object_row.is_delete_marker AND NOT object_row.is_versioned
  AND length(object_row.version) BETWEEN 1 AND 256
  AND object_row.metadata->>'mimetype'=media_row.mime AND object_row.metadata->>'size'=media_row.bytes::text;
 RETURN result;
END
$function$;
REVOKE ALL ON FUNCTION public.hoopchat_private_group_media_object(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_private_group_media_object(uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.hoopchat_finalize_private_group_media(
 p_media uuid,p_object uuid,p_version text,p_digest text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE media_row hoopcheck_private_group.media; object_row record;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE id=true AND enabled)
  OR p_digest IS NULL OR p_digest !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
 SELECT * INTO media_row FROM hoopcheck_private_group.media WHERE id=p_media FOR UPDATE;
 IF NOT FOUND OR NOT hoopcheck_private_group.eligible(media_row.owner_id)
  OR NOT EXISTS(SELECT FROM hoopcheck_private_group.route_test_permit AS permit
   WHERE permit.singleton AND permit.state='bound' AND permit.expires_at>clock_timestamp()
    AND permit.media_id=media_row.id AND permit.group_id=media_row.group_id AND permit.owner_id=media_row.owner_id)
 THEN RETURN false; END IF;
 IF media_row.state='approved' THEN RETURN media_row.object_id=p_object AND media_row.object_version=p_version AND media_row.sha256=p_digest; END IF;
 IF media_row.state<>'pending' THEN RETURN false; END IF;
 SELECT storage_object.* INTO object_row FROM storage.objects AS storage_object
 WHERE storage_object.id=p_object AND storage_object.version=p_version
  AND storage_object.bucket_id='hoopchat-group-private' AND storage_object.name=media_row.path
  AND storage_object.owner_id=media_row.owner_id::text AND storage_object.archived_at IS NULL
  AND NOT storage_object.is_delete_marker AND NOT storage_object.is_versioned
  AND storage_object.metadata->>'mimetype'=media_row.mime AND storage_object.metadata->>'size'=media_row.bytes::text;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE hoopcheck_private_group.media SET state='approved',object_id=p_object,
  object_version=p_version,sha256=p_digest WHERE id=p_media AND group_id=media_row.group_id AND owner_id=media_row.owner_id;
 RETURN FOUND;
END
$function$;
REVOKE ALL ON FUNCTION public.hoopchat_finalize_private_group_media(uuid,uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_finalize_private_group_media(uuid,uuid,text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.hoopchat_reserve_private_group_media(
 p_group uuid,p_message uuid,p_media uuid,p_mime text,p_bytes integer)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE v uuid:=hoopcheck_private_group.actor(); m hoopcheck_private_group.members;
 draft hoopcheck_private_group.media; permit hoopcheck_private_group.route_test_permit;
 asset_path text; ext text;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE id=true AND enabled) THEN
  RAISE EXCEPTION 'Private group media unavailable' USING errcode='42501'; END IF;
 SELECT * INTO permit FROM hoopcheck_private_group.route_test_permit AS candidate
 WHERE candidate.singleton AND candidate.state='bound' AND candidate.expires_at>clock_timestamp()
  AND candidate.owner_id=v AND candidate.group_id=p_group AND candidate.message_id=p_message
  AND candidate.media_id=p_media FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Private group media unavailable' USING errcode='42501'; END IF;
 PERFORM hoopcheck_private_group.lock_group(p_group);
 m:=hoopcheck_private_group.member(p_group,v);
 ext:=CASE p_mime WHEN 'image/jpeg' THEN 'jpg' WHEN 'audio/mp4' THEN 'm4a' WHEN 'application/pdf' THEN 'pdf' END;
 IF p_media IS NULL OR ext IS NULL OR p_bytes IS NULL OR p_bytes NOT BETWEEN 1 AND 3145728
  OR p_media<>permit.media_id OR p_group<>permit.group_id OR p_message<>permit.message_id
  OR NOT EXISTS(SELECT FROM hoopcheck_private_group.messages AS message_row
   WHERE message_row.group_id=p_group AND message_row.id=p_message AND message_row.sender_id=v
    AND message_row.created_at>=m.joined_at)
 THEN RAISE EXCEPTION 'Private group media unavailable' USING errcode='42501'; END IF;
 SELECT * INTO draft FROM hoopcheck_private_group.media AS media_row
 WHERE media_row.group_id=p_group AND media_row.message_id=p_message;
 asset_path:=v::text||'/'||p_media::text||'.'||ext;
 IF FOUND THEN
  IF draft.id=p_media AND draft.owner_id=v AND draft.path=asset_path AND draft.mime=p_mime
   AND draft.bytes=p_bytes AND draft.state='pending'
   AND draft.created_at>clock_timestamp()-interval '15 minutes'
  THEN RETURN jsonb_build_object('id',draft.id,'path',draft.path); END IF;
  RAISE EXCEPTION 'Private group media unavailable' USING errcode='42501';
 END IF;
 PERFORM pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v::text,734015));
 IF (SELECT count(*) FROM hoopcheck_private_group.media AS media_row
     WHERE media_row.owner_id=v AND media_row.created_at>clock_timestamp()-interval '1 hour')>=12
 THEN RAISE EXCEPTION 'Private group media limit reached' USING errcode='54000'; END IF;
 INSERT INTO hoopcheck_private_group.media(id,group_id,message_id,owner_id,path,mime,bytes)
 VALUES(p_media,p_group,p_message,v,asset_path,p_mime,p_bytes);
 RETURN jsonb_build_object('id',p_media,'path',asset_path);
END
$function$;
REVOKE ALL ON FUNCTION public.hoopchat_reserve_private_group_media(uuid,uuid,uuid,text,integer) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_reserve_private_group_media(uuid,uuid,uuid,text,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.hoopchat_may_upload_private_group_media(p_path text,p_owner text)
RETURNS boolean LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $function$
DECLARE v uuid; permit hoopcheck_private_group.route_test_permit;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE id=true AND enabled) THEN RETURN false; END IF;
 v:=hoopcheck_private_group.actor();
 SELECT * INTO permit FROM hoopcheck_private_group.route_test_permit AS candidate
 WHERE candidate.singleton AND candidate.state='bound' AND candidate.expires_at>clock_timestamp()
  AND candidate.owner_id=v;
 IF NOT FOUND THEN RETURN false; END IF;
 RETURN p_owner=v::text AND EXISTS(
  SELECT FROM hoopcheck_private_group.media AS media_row
  JOIN hoopcheck_private_group.members AS member_row
   ON member_row.group_id=media_row.group_id AND member_row.user_id=v
  JOIN hoopcheck_private_group.messages AS message_row
   ON message_row.group_id=media_row.group_id AND message_row.id=media_row.message_id AND message_row.sender_id=v
  WHERE media_row.owner_id=v AND media_row.path=p_path AND media_row.state='pending'
   AND media_row.group_id=permit.group_id AND media_row.message_id=permit.message_id
   AND media_row.id=permit.media_id AND message_row.created_at>=member_row.joined_at
   AND media_row.created_at>clock_timestamp()-interval '15 minutes');
EXCEPTION WHEN insufficient_privilege THEN RETURN false;
END
$function$;
REVOKE ALL ON FUNCTION public.hoopchat_may_upload_private_group_media(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_may_upload_private_group_media(text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.hoopchat_resolve_private_group_media(p_group uuid,p_media uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $function$
DECLARE v uuid:=hoopcheck_private_group.actor(); m hoopcheck_private_group.members; answer jsonb;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE id=true AND enabled) THEN RETURN NULL; END IF;
 m:=hoopcheck_private_group.member(p_group,v);
 SELECT jsonb_build_object('id',media_row.id,'path',media_row.path,'bytes',media_row.bytes,'mime',media_row.mime,
  'owner',media_row.owner_id,'object',media_row.object_id,'sha256',media_row.sha256) INTO answer
 FROM hoopcheck_private_group.media AS media_row
 JOIN hoopcheck_private_group.route_test_permit AS permit ON permit.singleton
  AND permit.state='bound' AND permit.expires_at>clock_timestamp()
  AND permit.group_id=media_row.group_id AND permit.media_id=media_row.id AND permit.owner_id=media_row.owner_id
 JOIN hoopcheck_private_group.messages AS message_row
  ON message_row.group_id=media_row.group_id AND message_row.id=media_row.message_id AND message_row.sender_id=media_row.owner_id
 JOIN storage.objects AS storage_object ON storage_object.id=media_row.object_id
  AND storage_object.version=media_row.object_version AND storage_object.archived_at IS NULL
  AND NOT storage_object.is_delete_marker AND NOT storage_object.is_versioned
  AND storage_object.bucket_id='hoopchat-group-private' AND storage_object.name=media_row.path
  AND storage_object.owner_id=media_row.owner_id::text
 WHERE media_row.id=p_media AND media_row.group_id=p_group AND media_row.state='approved'
  AND message_row.created_at>=m.joined_at AND hoopcheck_private_group.may_see(v,media_row.owner_id);
 RETURN answer;
END
$function$;
REVOKE ALL ON FUNCTION public.hoopchat_resolve_private_group_media(uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_resolve_private_group_media(uuid,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.hoopchat_private_group_media_index(p_group uuid,p_messages uuid[])
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $function$
DECLARE v uuid:=hoopcheck_private_group.actor(); m hoopcheck_private_group.members; result jsonb;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE id=true AND enabled) THEN RETURN '[]'::jsonb; END IF;
 m:=hoopcheck_private_group.member(p_group,v);
 IF p_messages IS NULL OR cardinality(p_messages)>50 THEN RAISE EXCEPTION 'Invalid media page' USING errcode='22023'; END IF;
 SELECT coalesce(jsonb_agg(jsonb_build_object('message_id',media_row.message_id,'id',media_row.id,
  'bytes',media_row.bytes,'mime',media_row.mime) ORDER BY media_row.id),'[]'::jsonb) INTO result
 FROM hoopcheck_private_group.media AS media_row
 JOIN hoopcheck_private_group.route_test_permit AS permit ON permit.singleton
  AND permit.state='bound' AND permit.expires_at>clock_timestamp()
  AND permit.group_id=media_row.group_id AND permit.media_id=media_row.id AND permit.owner_id=media_row.owner_id
 JOIN hoopcheck_private_group.messages AS message_row ON message_row.group_id=media_row.group_id
  AND message_row.id=media_row.message_id AND message_row.sender_id=media_row.owner_id
 JOIN storage.objects AS storage_object ON storage_object.id=media_row.object_id
  AND storage_object.version=media_row.object_version AND storage_object.archived_at IS NULL
  AND NOT storage_object.is_delete_marker AND NOT storage_object.is_versioned
  AND storage_object.bucket_id='hoopchat-group-private' AND storage_object.name=media_row.path
  AND storage_object.owner_id=media_row.owner_id::text
 WHERE media_row.group_id=p_group AND media_row.message_id=ANY(p_messages) AND media_row.state='approved'
  AND message_row.created_at>=m.joined_at AND hoopcheck_private_group.may_see(v,media_row.owner_id);
 RETURN result;
END
$function$;
REVOKE ALL ON FUNCTION public.hoopchat_private_group_media_index(uuid,uuid[]) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_private_group_media_index(uuid,uuid[]) TO authenticated;

CREATE OR REPLACE FUNCTION public.hoopchat_review_private_group_media(p_media uuid,p_object uuid,p_digest text,p_approved boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE media_row hoopcheck_private_group.media; verified_version text;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE id=true AND enabled) OR p_approved IS NULL THEN RETURN false; END IF;
 SELECT * INTO media_row FROM hoopcheck_private_group.media WHERE id=p_media FOR UPDATE;
 IF NOT FOUND OR NOT hoopcheck_private_group.eligible(media_row.owner_id)
  OR NOT EXISTS(SELECT FROM hoopcheck_private_group.route_test_permit AS permit WHERE permit.singleton
   AND permit.state='bound' AND permit.expires_at>clock_timestamp() AND permit.media_id=media_row.id
   AND permit.group_id=media_row.group_id AND permit.owner_id=media_row.owner_id)
 THEN RETURN false; END IF;
 IF NOT p_approved THEN
  UPDATE hoopcheck_private_group.media SET state='rejected',object_id=NULL,object_version=NULL,sha256=NULL WHERE id=p_media;
  RETURN true;
 END IF;
 IF media_row.state='approved' THEN RETURN media_row.object_id=p_object AND media_row.sha256=p_digest; END IF;
 IF media_row.state<>'pending' OR p_digest IS NULL OR p_digest !~ '^[a-f0-9]{64}$' THEN RETURN false; END IF;
 SELECT storage_object.version INTO verified_version FROM storage.objects AS storage_object WHERE storage_object.id=p_object
   AND storage_object.bucket_id='hoopchat-group-private' AND storage_object.name=media_row.path
   AND storage_object.owner_id=media_row.owner_id::text AND storage_object.metadata->>'mimetype'=media_row.mime
    AND storage_object.metadata->>'size'=media_row.bytes::text AND storage_object.archived_at IS NULL
    AND NOT storage_object.is_delete_marker AND NOT storage_object.is_versioned
    AND length(storage_object.version) BETWEEN 1 AND 256;
 IF NOT FOUND THEN RETURN false; END IF;
 UPDATE hoopcheck_private_group.media SET state='approved',object_id=p_object,
  object_version=verified_version,sha256=p_digest WHERE id=p_media;
 RETURN true;
END
$function$;
ALTER FUNCTION public.hoopchat_review_private_group_media(uuid,uuid,text,boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopchat_review_private_group_media(uuid,uuid,text,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_review_private_group_media(uuid,uuid,text,boolean) TO service_role;

CREATE OR REPLACE FUNCTION public.hoopchat_test_private_group_route_cleanup(p_run_id text,p_head_sha text)
RETURNS uuid[] LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE permit hoopcheck_private_group.route_test_permit; v_owner_user_id uuid; v_outsider_user_id uuid;
 v_account_ids uuid[]; v_deleted integer;
BEGIN
 SELECT * INTO permit FROM hoopcheck_private_group.route_test_permit AS candidate
 WHERE candidate.singleton AND candidate.project_ref='oibsppyngtbfaitlxlvl'
  AND candidate.run_id=p_run_id AND candidate.head_sha=p_head_sha
  AND candidate.state IN ('staged','running','bound') AND candidate.expires_at>clock_timestamp() FOR UPDATE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT owner_user.id INTO v_owner_user_id FROM auth.users AS owner_user
  WHERE owner_user.email='hc-media-route-'||p_run_id||'-owner@example.invalid';
 SELECT outsider_user.id INTO v_outsider_user_id FROM auth.users AS outsider_user
  WHERE outsider_user.email='hc-media-route-'||p_run_id||'-outsider@example.invalid';
 SELECT coalesce(array_agg(account_user.id ORDER BY account_user.id),'{}'::uuid[]) INTO v_account_ids
  FROM auth.users AS account_user WHERE account_user.email IN
   ('hc-media-route-'||p_run_id||'-owner@example.invalid','hc-media-route-'||p_run_id||'-outsider@example.invalid');
 IF cardinality(v_account_ids)>2 OR
   (permit.owner_id IS NOT NULL AND v_owner_user_id IS NOT NULL AND permit.owner_id<>v_owner_user_id) OR
   (permit.outsider_id IS NOT NULL AND v_outsider_user_id IS NOT NULL AND permit.outsider_id<>v_outsider_user_id) OR
   (permit.state='bound' AND (permit.owner_id IS NULL OR permit.outsider_id IS NULL OR
     v_owner_user_id IS DISTINCT FROM permit.owner_id OR v_outsider_user_id IS DISTINCT FROM permit.outsider_id)) OR
   EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopchat-group-private')
 THEN RETURN NULL; END IF;
 IF EXISTS(SELECT FROM hoopcheck_private_group.groups AS group_row WHERE group_row.id=permit.group_id) THEN
  IF permit.state<>'bound' OR v_owner_user_id IS NULL OR v_outsider_user_id IS NULL
   OR NOT EXISTS(SELECT FROM hoopcheck_private_group.groups AS group_row
      WHERE group_row.id=permit.group_id AND group_row.creator_id=permit.owner_id
       AND group_row.name='Route qualification '||p_run_id)
   OR (SELECT count(*) FROM hoopcheck_private_group.members AS member_row WHERE member_row.group_id=permit.group_id)<>1
   OR NOT EXISTS(SELECT FROM hoopcheck_private_group.members AS member_row
      WHERE member_row.group_id=permit.group_id AND member_row.user_id=permit.owner_id)
   OR (SELECT count(*) FROM hoopcheck_private_group.messages AS message_row WHERE message_row.group_id=permit.group_id)<>1
   OR NOT EXISTS(SELECT FROM hoopcheck_private_group.messages AS message_row
      WHERE message_row.group_id=permit.group_id AND message_row.id=permit.message_id
       AND message_row.sender_id=permit.owner_id AND message_row.body='Temporary signed-route qualification fixture')
   OR EXISTS(SELECT FROM hoopcheck_private_group.media AS media_row
      WHERE media_row.id<>permit.media_id OR media_row.group_id<>permit.group_id
       OR media_row.owner_id<>permit.owner_id OR media_row.message_id<>permit.message_id
       OR media_row.path<>permit.owner_id::text||'/'||permit.media_id::text||'.jpg'
       OR media_row.mime<>'image/jpeg' OR media_row.bytes<>8)
   OR EXISTS(SELECT FROM hoopcheck_private_group.groups AS group_row
      WHERE group_row.creator_id IN (permit.owner_id,permit.outsider_id) AND group_row.id<>permit.group_id)
   OR EXISTS(SELECT FROM hoopcheck_private_group.members AS member_row
      WHERE member_row.user_id IN (permit.owner_id,permit.outsider_id) AND member_row.group_id<>permit.group_id)
   OR EXISTS(SELECT FROM hoopcheck_private_group.messages AS message_row
      WHERE message_row.sender_id IN (permit.owner_id,permit.outsider_id) AND message_row.group_id<>permit.group_id)
   OR EXISTS(SELECT FROM hoopcheck_private_group.media AS media_row
      WHERE media_row.owner_id IN (permit.owner_id,permit.outsider_id) AND media_row.group_id<>permit.group_id)
  THEN RETURN NULL; END IF;
  DELETE FROM hoopcheck_private_group.groups AS group_row
   WHERE group_row.id=permit.group_id AND group_row.creator_id=permit.owner_id
    AND group_row.name='Route qualification '||p_run_id;
  GET DIAGNOSTICS v_deleted=ROW_COUNT;
  IF v_deleted<>1 THEN RETURN NULL; END IF;
 ELSE
  IF EXISTS(SELECT FROM hoopcheck_private_group.groups AS group_row WHERE group_row.name='Route qualification '||p_run_id)
   OR EXISTS(SELECT FROM hoopcheck_private_group.groups AS group_row
      WHERE group_row.creator_id IN (v_owner_user_id,v_outsider_user_id))
   OR EXISTS(SELECT FROM hoopcheck_private_group.members AS member_row
      WHERE member_row.user_id IN (v_owner_user_id,v_outsider_user_id))
   OR EXISTS(SELECT FROM hoopcheck_private_group.messages AS message_row
      WHERE message_row.sender_id IN (v_owner_user_id,v_outsider_user_id))
   OR EXISTS(SELECT FROM hoopcheck_private_group.media AS media_row
      WHERE media_row.owner_id IN (v_owner_user_id,v_outsider_user_id))
  THEN RETURN NULL; END IF;
 END IF;
 IF EXISTS(SELECT FROM hoopcheck_private_group.media)
  OR EXISTS(SELECT FROM hoopcheck_private_group.groups AS group_row WHERE group_row.id=permit.group_id
    OR group_row.name='Route qualification '||p_run_id)
 THEN RETURN NULL; END IF;
 UPDATE hoopcheck_private_group.route_test_permit AS target SET state='cleaning'
 WHERE target.singleton AND target.run_id=p_run_id AND target.head_sha=p_head_sha
   AND target.state IN ('staged','running','bound');
 GET DIAGNOSTICS v_deleted=ROW_COUNT;
 IF v_deleted<>1 THEN RETURN NULL; END IF;
 RETURN v_account_ids;
END
$function$;
REVOKE ALL ON FUNCTION public.hoopchat_test_private_group_route_cleanup(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_test_private_group_route_cleanup(text,text) TO service_role;

CREATE OR REPLACE FUNCTION public.hoopchat_test_private_group_route_finalize(p_run_id text,p_head_sha text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
DECLARE permit hoopcheck_private_group.route_test_permit; v_deleted integer;
BEGIN
 SELECT * INTO permit FROM hoopcheck_private_group.route_test_permit AS candidate
  WHERE candidate.singleton AND candidate.run_id=p_run_id AND candidate.head_sha=p_head_sha
   AND candidate.project_ref='oibsppyngtbfaitlxlvl' AND candidate.state='cleaning' FOR UPDATE;
 IF NOT FOUND THEN RETURN false; END IF;
 IF EXISTS(SELECT FROM auth.users AS account_user WHERE account_user.email IN
     ('hc-media-route-'||p_run_id||'-owner@example.invalid','hc-media-route-'||p_run_id||'-outsider@example.invalid'))
  OR EXISTS(SELECT FROM public.profiles AS profile_row WHERE profile_row.id IN (permit.owner_id,permit.outsider_id))
  OR EXISTS(SELECT FROM auth.sessions AS session WHERE session.user_id IN (permit.owner_id,permit.outsider_id))
  OR EXISTS(SELECT FROM hoopcheck_private_group.groups AS group_row WHERE group_row.id=permit.group_id
    OR group_row.name='Route qualification '||p_run_id)
  OR EXISTS(SELECT FROM hoopcheck_private_group.media)
  OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopchat-group-private')
 THEN RETURN false; END IF;
 DELETE FROM hoopcheck_private_group.route_test_permit AS target
  WHERE target.singleton AND target.run_id=p_run_id AND target.head_sha=p_head_sha AND target.state='cleaning';
 GET DIAGNOSTICS v_deleted=ROW_COUNT;
 RETURN v_deleted=1;
END
$function$;
REVOKE ALL ON FUNCTION public.hoopchat_test_private_group_route_finalize(text,text) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopchat_test_private_group_route_finalize(text,text) TO service_role;

-- The switch is global, while the definitions above make the permit the only
-- eligible media path. The transaction cannot expose a broad write window.
UPDATE hoopcheck_private_group.media_switch SET enabled=true WHERE id=true AND enabled=false;
DO $gate$
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_private_group.media_switch WHERE id=true AND enabled)
  OR EXISTS(SELECT FROM hoopcheck_private_group.media)
  OR EXISTS(SELECT FROM storage.objects WHERE bucket_id='hoopchat-group-private')
 THEN RAISE EXCEPTION 'Scoped Test media route did not stage cleanly'; END IF;
END
$gate$;
NOTIFY pgrst,'reload schema';
COMMIT;
