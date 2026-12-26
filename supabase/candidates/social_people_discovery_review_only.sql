-- Source-only review candidate. Install only after the exact reviewed follow-privacy core,
-- dark traffic parity and per-owner identity disclosure copy have been approved.
-- This does not alter existing legacy profile, directory, review or membership access.
BEGIN;
DO $guard$
BEGIN
 IF to_regnamespace('hoopcheck_people_private') IS NOT NULL
 OR NOT EXISTS(SELECT 1 FROM pg_namespace n WHERE n.oid=to_regnamespace('hoopcheck_follow_private')
     AND pg_get_userbyid(n.nspowner)='postgres'
     AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(n.nspacl,acldefault('n',n.nspowner))) a WHERE a.grantee<>n.nspowner))
 OR to_regclass('hoopcheck_follow_private.account_modes') IS NULL
 OR to_regclass('hoopcheck_follow_private.requests') IS NULL
 OR to_regclass('hoopcheck_follow_private.config') IS NULL
 OR (SELECT count(*) FROM pg_class c WHERE c.oid IN (to_regclass('hoopcheck_follow_private.account_modes'),to_regclass('hoopcheck_follow_private.requests'),to_regclass('hoopcheck_follow_private.config'))
     AND c.relkind='r' AND c.relrowsecurity AND pg_get_userbyid(c.relowner)='postgres'
     AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(c.relacl,acldefault('r',c.relowner))) a WHERE a.grantee<>c.relowner)
     AND NOT EXISTS(SELECT 1 FROM pg_attribute a WHERE a.attrelid=c.oid AND a.attacl IS NOT NULL))<>3
 OR (SELECT count(*) FROM pg_attribute a WHERE a.attrelid=to_regclass('hoopcheck_follow_private.account_modes')
     AND a.attnum>0 AND NOT a.attisdropped AND a.attnotnull AND
     ((a.attname='owner_id' AND a.atttypid='uuid'::regtype) OR (a.attname='mode' AND a.atttypid='text'::regtype)
      OR (a.attname='updated_at' AND a.atttypid='timestamptz'::regtype)))<>3
 OR (SELECT count(*) FROM pg_attribute a WHERE a.attrelid=to_regclass('hoopcheck_follow_private.account_modes') AND a.attnum>0 AND NOT a.attisdropped)<>3
 OR NOT EXISTS(SELECT 1 FROM pg_constraint c WHERE c.conrelid=to_regclass('hoopcheck_follow_private.requests')
     AND c.contype='p' AND pg_get_constraintdef(c.oid)='PRIMARY KEY (owner_id, requester_id)')
 OR NOT EXISTS(SELECT 1 FROM pg_constraint c WHERE c.conrelid=to_regclass('hoopcheck_follow_private.account_modes')
     AND c.contype='p' AND pg_get_constraintdef(c.oid)='PRIMARY KEY (owner_id)')
 OR NOT EXISTS(SELECT 1 FROM pg_constraint c WHERE c.conrelid=to_regclass('hoopcheck_follow_private.account_modes')
     AND c.contype='c' AND c.convalidated AND pg_get_constraintdef(c.oid)='CHECK ((mode = ANY (ARRAY[''public''::text, ''private''::text])))')
 OR NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_follow_private.lock_graph()')
     AND md5(p.prosrc)='555cd031c018d35e788d961194d7139c' AND p.prosecdef AND p.provolatile='v'
     AND pg_get_userbyid(p.proowner)='postgres' AND p.proconfig=ARRAY['search_path=""']
     AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee<>p.proowner))
 OR EXISTS(SELECT 1 FROM (VALUES
 ('hoopcheck_deletion_private.active_caller_session()','1361ba8ef698c8941d96aafaa067a4e0'),
 ('hoopcheck_security.mfa_satisfied()','a33b1ec1ad58e5d6539e8ba490b1392e'),
 ('hoopcheck_player_market.deletion_blocked(uuid)','62433f4f9cc9f962e2351b580fcf4f03'),
 ('public.hoopcheck_account_privacy_enabled()','4f6883f925b6f35e15bdd75db0bbfc52'),
 ('public.public_follow_account_view(uuid)','827f8bba957196851c89c1dc341c9f5c'),
 ('hoopcheck_follow_private.mode_for(uuid)','76755148119c18a8c568d9b29d2b80a5')
 ) x(signature,body) WHERE NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(x.signature)
 AND md5(p.prosrc)=x.body AND p.prosecdef AND p.provolatile='s'
 AND pg_get_userbyid(p.proowner)='postgres' AND p.proconfig=ARRAY['search_path=""']))
 THEN RAISE EXCEPTION 'People discovery prerequisites drift or not installed'; END IF;
END
$guard$;
CREATE SCHEMA hoopcheck_people_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA hoopcheck_people_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_people_private.config(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),enabled boolean NOT NULL DEFAULT false);
INSERT INTO hoopcheck_people_private.config VALUES(true,false);
ALTER TABLE hoopcheck_people_private.config ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE hoopcheck_people_private.config FROM PUBLIC,anon,authenticated,service_role;

-- Six actual account roles. Team/league records and creator tags are distinct
-- entities, not additional authenticated profile types. Only confirmed normal
-- accounts are eligible; no staff/admin bypass and no caller-selected viewer.
CREATE FUNCTION hoopcheck_people_private.eligible(p_owner uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_owner IS NOT NULL AND EXISTS(
 SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id=p.id
 WHERE p.id=p_owner AND p.account_type IN ('player','coach','manager','scout','agent','fan')
 AND p.moderation_status='normal' AND u.role='authenticated' AND u.is_anonymous IS FALSE
 AND u.deleted_at IS NULL AND (u.email_confirmed_at IS NOT NULL OR u.phone_confirmed_at IS NOT NULL)
 AND (u.banned_until IS NULL OR u.banned_until<=now()))
 AND NOT EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p_owner)
 AND NOT hoopcheck_player_market.deletion_blocked(p_owner)
$$;
CREATE FUNCTION hoopcheck_people_private.caller_allowed() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(auth.uid() IS NOT NULL AND auth.jwt()->>'role'='authenticated'
 AND hoopcheck_deletion_private.active_caller_session() AND hoopcheck_security.mfa_satisfied()
 AND hoopcheck_people_private.eligible(auth.uid()),false)
$$;
CREATE FUNCTION hoopcheck_people_private.enabled() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((SELECT enabled FROM hoopcheck_people_private.config WHERE singleton),false)
 AND public.hoopcheck_account_privacy_enabled()
$$;
-- Legacy hidden profiles never become automatically discoverable when the new
-- social config changes. Only an explicit new owner mode record (after approved
-- disclosure copy) or the existing public legacy identity can expose this card.
-- No rich legacy access or profile_visibility is changed by this predicate.
CREATE FUNCTION hoopcheck_people_private.discoverable(p_owner uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(hoopcheck_people_private.eligible(p_owner)
 AND NOT EXISTS(SELECT 1 FROM public.user_blocks b
 WHERE (b.blocker_id=auth.uid() AND b.blocked_id=p_owner) OR (b.blocker_id=p_owner AND b.blocked_id=auth.uid()))
 AND (p_owner=auth.uid() OR EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.profile_visibility='public')
 OR EXISTS(SELECT 1 FROM hoopcheck_follow_private.account_modes m WHERE m.owner_id=p_owner AND m.mode IN ('public','private'))),false)
$$;
-- Only explicitly approved owner-scoped public avatar paths, no signed links,
-- foreign owner object, query string, external URL or raw private storage path.
-- The client additionally binds the URL to its exact configured project origin.
CREATE FUNCTION hoopcheck_people_private.identity(p_owner uuid) RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object(
 'id',p.id,
 'name',nullif(left(btrim(p.display_name),100),''),
 'username',CASE WHEN p.username ~ '^[A-Za-z0-9_]{3,20}$' THEN p.username ELSE NULL END,
 'role',p.account_type,
 'avatar',CASE WHEN p.avatar_moderation_status='approved' AND p.avatar_url ~ (
 '^https://[a-z0-9]{20}\.supabase\.co/storage/v1/object/public/profile-avatars/'||p.id::text||'/avatar-[A-Za-z0-9-]{1,180}\.(jpg|jpeg|png|webp)$')
 THEN p.avatar_url ELSE NULL END)
 FROM public.profiles p WHERE p.id=p_owner
 AND (nullif(btrim(p.display_name),'') IS NOT NULL OR p.username ~ '^[A-Za-z0-9_]{3,20}$')
$$;
-- Explicit owner confirmation of the existing default social Public mode.
-- A legacy private/players-only identity with no mode record otherwise has no
-- affirmative consent path: the existing switch offers only a private
-- transition (which is held until media proof). This does not change mode,
-- approve requests, change legacy profile_visibility, nor expose rich content.
-- Existing old clients never call this distinct disclosure endpoint. No
-- backfill, implicit selection, caller-supplied owner or data/media mutation.
CREATE FUNCTION public.my_people_public_discovery(p_confirm_current_public boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 DECLARE uid uuid:=auth.uid(); legacy_visibility text; current_mode text; registered boolean:=false;
 BEGIN
 IF p_confirm_current_public IS NULL OR NOT hoopcheck_people_private.caller_allowed() THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 IF NOT hoopcheck_people_private.enabled() THEN RETURN jsonb_build_object('status','held'); END IF;
 IF p_confirm_current_public THEN
  PERFORM hoopcheck_follow_private.lock_graph();
  IF NOT hoopcheck_people_private.caller_allowed() THEN RETURN jsonb_build_object('status','unavailable'); END IF;
  IF NOT hoopcheck_people_private.enabled() THEN RETURN jsonb_build_object('status','held'); END IF;
  SELECT p.profile_visibility INTO legacy_visibility FROM public.profiles p WHERE p.id=uid FOR UPDATE;
 ELSE
  SELECT p.profile_visibility INTO legacy_visibility FROM public.profiles p WHERE p.id=uid;
 END IF;
 IF legacy_visibility IS NULL OR legacy_visibility NOT IN ('public','private','players_only')
 OR hoopcheck_people_private.identity(uid) IS NULL THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 SELECT m.mode INTO current_mode FROM hoopcheck_follow_private.account_modes m WHERE m.owner_id=uid;
 IF FOUND THEN
  IF current_mode IS NULL OR current_mode NOT IN ('public','private') THEN RETURN jsonb_build_object('status','unavailable'); END IF;
  RETURN jsonb_build_object('status','ok','viewer',uid,'needs_confirmation',false,'registered',false);
 END IF;
 IF hoopcheck_follow_private.mode_for(uid) IS DISTINCT FROM 'public'
 OR EXISTS(SELECT 1 FROM hoopcheck_follow_private.requests r WHERE r.owner_id=uid)
 THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 IF legacy_visibility='public' THEN RETURN jsonb_build_object('status','ok','viewer',uid,'needs_confirmation',false,'registered',false); END IF;
 IF p_confirm_current_public THEN
  -- No conflict/retry/upsert: concurrent administrative drift aborts rather
  -- than overwriting any explicit mode. This is an explicit selection only.
  INSERT INTO hoopcheck_follow_private.account_modes(owner_id,mode) VALUES(uid,'public');
  registered:=true;
 END IF;
 RETURN jsonb_build_object('status','ok','viewer',uid,'needs_confirmation',NOT registered,'registered',registered);
 END
$$;
-- Bounded literal search: @ is exact, otherwise case-insensitive substring for
-- names and handles; SQL wildcard syntax is not interpolated. No empty query,
-- public enumeration, total-account census or unbounded cursor.
CREATE FUNCTION public.search_social_people(p_query text,p_limit integer DEFAULT 12,p_offset integer DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
 DECLARE uid uuid:=auth.uid(); term text; exact boolean; result jsonb; extra boolean;
 BEGIN
 IF NOT hoopcheck_people_private.caller_allowed() THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 IF NOT hoopcheck_people_private.enabled() THEN RETURN jsonb_build_object('status','held'); END IF;
 IF p_query IS NULL OR length(p_query)>100 OR p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 20 OR p_offset IS NULL OR p_offset NOT BETWEEN 0 AND 200
 THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 term:=lower(btrim(p_query)); exact:=left(term,1)='@';
 IF exact THEN term:=substr(term,2); IF term !~ '^[a-z0-9_]{3,20}$' OR p_offset<>0 THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 ELSIF length(term)<2 OR term ~ '[[:cntrl:]]' OR term !~ '[[:alnum:]]' THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 WITH matched AS MATERIALIZED (
 SELECT p.id,CASE WHEN lower(p.username)=term THEN 0 WHEN lower(btrim(p.display_name))=term THEN 1
 WHEN strpos(lower(btrim(p.display_name)),term)=1 OR strpos(lower(p.username),term)=1 THEN 2 ELSE 3 END AS rank,
 coalesce(lower(btrim(p.display_name)),lower(p.username),'') AS label
 FROM public.profiles p WHERE
 (CASE WHEN exact THEN lower(p.username)=term AND p.username ~ '^[A-Za-z0-9_]{3,20}$'
 ELSE strpos(lower(btrim(p.display_name)),term)>0 OR (p.username ~ '^[A-Za-z0-9_]{3,20}$' AND strpos(lower(p.username),term)>0) END)
 AND hoopcheck_people_private.discoverable(p.id)
 AND (nullif(btrim(p.display_name),'') IS NOT NULL OR p.username ~ '^[A-Za-z0-9_]{3,20}$')
 ORDER BY rank,label,p.id OFFSET p_offset LIMIT p_limit+1
 ), numbered AS (SELECT *,row_number() OVER(ORDER BY rank,label,id) AS n FROM matched)
 SELECT coalesce(jsonb_agg(hoopcheck_people_private.identity(id) ORDER BY n) FILTER(WHERE n<=p_limit),'[]'::jsonb),
 coalesce(bool_or(n>p_limit),false) INTO result,extra FROM numbered;
 -- A case-insensitive handle is unique in Production; Test legacy rows lack
 -- uniqueness. Do not choose between duplicate exact handles on a drifted catalog.
 IF exact AND (jsonb_array_length(result)>1 OR extra) THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 RETURN jsonb_build_object('status','ok','viewer',uid,'rows',result,'has_more',NOT exact AND extra AND p_offset+p_limit<=200);
 END
$$;
-- Reauthorize a tapped identity. Expose counts only from the reviewed existing
-- receipt; no guessed zero, no follower list, content, contacts, or old country.
-- Legacy role/tier routes are independent; only an eligible public Player
-- directory target gets a possible rich-profile link, and its own route rechecks.
CREATE FUNCTION public.get_social_person(p_person uuid) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
 DECLARE uid uuid:=auth.uid(); identity jsonb; mode_value text; view_receipt jsonb;
 legacy_public boolean; rich boolean:=false; locked boolean:=true;
 BEGIN
 IF NOT hoopcheck_people_private.caller_allowed() THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 IF NOT hoopcheck_people_private.enabled() THEN RETURN jsonb_build_object('status','held'); END IF;
 IF NOT hoopcheck_people_private.discoverable(p_person) THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 identity:=hoopcheck_people_private.identity(p_person);
 IF identity IS NULL THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 mode_value:=hoopcheck_follow_private.mode_for(p_person);
 IF mode_value NOT IN ('public','private') OR mode_value IS NULL THEN RETURN jsonb_build_object('status','unavailable'); END IF;
 SELECT p.profile_visibility='public' INTO legacy_public FROM public.profiles p WHERE p.id=p_person;
 view_receipt:=public.public_follow_account_view(p_person);
 IF view_receipt->>'status' IS DISTINCT FROM 'ok' OR view_receipt->>'target_mode' IS DISTINCT FROM mode_value
 THEN view_receipt:=NULL; END IF;
 locked:=uid<>p_person AND (legacy_public IS DISTINCT FROM true OR (view_receipt->>'content_allowed') IS DISTINCT FROM 'true');
 rich:=NOT locked AND identity->>'role'='player' AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=uid AND p.account_type IN ('player','coach','manager','scout','agent'));
 RETURN jsonb_build_object('status','ok','viewer',uid,'person',identity,'mode',mode_value,'locked',locked,'player_directory',rich,'follow_view',view_receipt);
 END
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_people_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.search_social_people(text,integer,integer),public.get_social_person(uuid),public.my_people_public_discovery(boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.search_social_people(text,integer,integer),public.get_social_person(uuid),public.my_people_public_discovery(boolean) TO authenticated;
ROLLBACK;
