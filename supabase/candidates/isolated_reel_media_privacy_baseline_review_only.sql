-- Isolated HoopCheck Test only. Review-only, terminal ROLLBACK.
-- Real production privacy core and media transition; no new admission or feature.
-- Original reviewed core body and media definitions preserved, except:
-- * exact isolated preimage replaces the incompatible production legacy preflight
-- * existing validated no-self check stays validated
-- * absent legacy RPCs receive explicitly pinned production ACLs
-- Test missing content-boundary shares baseline remains a separate hold; this
-- is NOT complete content parity, playback evidence, or a release authorization.
BEGIN;
DO $isolated$
BEGIN
 IF to_regnamespace('hoopcheck_follow_private') IS NOT NULL
 OR to_regprocedure('public.hoopcheck_media_issue_allowed(uuid,boolean)') IS NOT NULL
 OR to_regprocedure('public.get_public_follow_list(text,text,uuid,uuid)') IS NOT NULL
 OR to_regprocedure('public.get_public_following_count(uuid)') IS NOT NULL
 OR to_regprocedure('public.get_shared_team_followers(uuid)') IS NOT NULL
 OR md5(pg_get_functiondef(to_regprocedure('public.get_follow_count(text,uuid)'))) IS DISTINCT FROM 'ca7d147aa5ad12dc8ded16fb9af23970'
 OR (SELECT proacl::text FROM pg_proc WHERE oid=to_regprocedure('public.get_follow_count(text,uuid)')) IS DISTINCT FROM '{=X/postgres,postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_deletion_private.active_caller_session()'))) IS DISTINCT FROM '29bec7238dad13817146f8eb1585db03'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_player_market.deletion_blocked(uuid)'))) IS DISTINCT FROM '401a5a5004592e34b5147f9ab82943f6'
 OR md5(pg_get_functiondef(to_regprocedure('hoopcheck_security.mfa_satisfied()'))) IS DISTINCT FROM '86be516e80772e4a4f5f098424ccf1a0'
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.follow_relationships') AND conname='follow_relationships_isolated_profile_fkey' AND pg_get_constraintdef(oid)='FOREIGN KEY (follower_id) REFERENCES profiles(id) ON DELETE CASCADE')
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.follow_relationships') AND conname='follow_relationships_target_type_check' AND pg_get_constraintdef(oid)='CHECK ((target_type = ANY (ARRAY[''team''::text, ''player''::text, ''league''::text, ''fan''::text])))')
 OR NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.follow_relationships') AND conname='follow_relationships_no_self' AND convalidated AND pg_get_constraintdef(oid)='CHECK (((follower_id <> target_id) OR (target_type <> ALL (ARRAY[''player''::text, ''fan''::text]))))')
 THEN RAISE EXCEPTION 'Exact isolated follow/media preimage is absent or changed'; END IF;
END $isolated$;
CREATE SCHEMA hoopcheck_follow_private AUTHORIZATION postgres;
REVOKE ALL ON SCHEMA hoopcheck_follow_private FROM PUBLIC,anon,authenticated,service_role;
CREATE TABLE hoopcheck_follow_private.config(singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,ever_enabled boolean NOT NULL DEFAULT false CHECK(NOT enabled OR ever_enabled));
INSERT INTO hoopcheck_follow_private.config VALUES(true,false,false);
CREATE TABLE hoopcheck_follow_private.account_modes(owner_id uuid PRIMARY KEY REFERENCES public.profiles(id) ON DELETE CASCADE,
 mode text NOT NULL CHECK(mode IN ('public','private')),updated_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE hoopcheck_follow_private.requests(owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
 requester_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,requested_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(owner_id,requester_id),CHECK(owner_id<>requester_id));
CREATE INDEX follow_request_owner_cursor ON hoopcheck_follow_private.requests(owner_id,requested_at DESC,requester_id DESC);
CREATE INDEX follow_request_by_requester ON hoopcheck_follow_private.requests(requester_id,owner_id);
ALTER TABLE hoopcheck_follow_private.config ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_follow_private.account_modes ENABLE ROW LEVEL SECURITY;
ALTER TABLE hoopcheck_follow_private.requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA hoopcheck_follow_private FROM PUBLIC,anon,authenticated,service_role;
ALTER TABLE public.follow_relationships DROP CONSTRAINT follow_relationships_target_type_check;
ALTER TABLE public.follow_relationships ADD CONSTRAINT follow_relationships_target_type_check CHECK(target_type IN ('team','player','league','fan','account'));
ALTER TABLE public.follow_relationships DROP CONSTRAINT follow_relationships_no_self;
ALTER TABLE public.follow_relationships ADD CONSTRAINT follow_relationships_no_self CHECK(follower_id<>target_id OR target_type NOT IN ('player','fan','account'));

CREATE FUNCTION hoopcheck_follow_private.lock_graph() RETURNS void LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 SELECT pg_catalog.pg_advisory_xact_lock(18305914,20261225)
$$;
CREATE FUNCTION hoopcheck_follow_private.latch_enabled() RETURNS trigger LANGUAGE plpgsql SET search_path='' AS $$
BEGIN PERFORM hoopcheck_follow_private.lock_graph(); NEW.ever_enabled:=OLD.ever_enabled OR NEW.enabled; RETURN NEW; END $$;
CREATE TRIGGER follow_latch_enabled BEFORE UPDATE ON hoopcheck_follow_private.config FOR EACH ROW EXECUTE FUNCTION hoopcheck_follow_private.latch_enabled();

CREATE FUNCTION public.hoopcheck_account_privacy_enabled() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((SELECT enabled FROM hoopcheck_follow_private.config WHERE singleton),false)
$$;
CREATE FUNCTION public.hoopcheck_account_privacy_policy_active() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.hoopcheck_account_privacy_enabled()
 OR coalesce((SELECT ever_enabled FROM hoopcheck_follow_private.config WHERE singleton),true)
 OR EXISTS(SELECT 1 FROM hoopcheck_follow_private.account_modes WHERE mode='private')
 OR EXISTS(SELECT 1 FROM hoopcheck_follow_private.requests)
$$;
REVOKE ALL ON FUNCTION public.hoopcheck_account_privacy_enabled(),public.hoopcheck_account_privacy_policy_active() FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopcheck_account_privacy_enabled(),public.hoopcheck_account_privacy_policy_active() TO anon,authenticated,service_role;
CREATE FUNCTION hoopcheck_follow_private.lock_graph_trigger() RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 BEGIN IF public.hoopcheck_account_privacy_policy_active() THEN PERFORM hoopcheck_follow_private.lock_graph(); END IF; RETURN NULL; END
$$;
CREATE FUNCTION hoopcheck_follow_private.mode_for(p_owner uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce((SELECT mode FROM hoopcheck_follow_private.account_modes WHERE owner_id=p_owner),'public')
$$;
CREATE FUNCTION hoopcheck_follow_private.available(p_owner uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT p_owner IS NOT NULL AND EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.moderation_status IS DISTINCT FROM 'suspended')
 AND NOT hoopcheck_player_market.deletion_blocked(p_owner)
 AND EXISTS(SELECT 1 FROM auth.users u WHERE u.id=p_owner AND u.role='authenticated' AND (u.banned_until IS NULL OR u.banned_until<=now()))
$$;
CREATE FUNCTION hoopcheck_follow_private.blocked(p_a uuid,p_b uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.user_blocks b WHERE (b.blocker_id=p_a AND b.blocked_id=p_b) OR (b.blocker_id=p_b AND b.blocked_id=p_a))
$$;
CREATE FUNCTION hoopcheck_follow_private.accepted(p_viewer uuid,p_owner uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.follow_relationships fr WHERE fr.follower_id=p_viewer AND fr.target_id=p_owner AND fr.target_type IN ('player','fan','account'))
$$;
CREATE FUNCTION hoopcheck_follow_private.caller_ok() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(hoopcheck_deletion_private.active_caller_session() AND hoopcheck_security.mfa_satisfied() AND hoopcheck_follow_private.available(auth.uid()),false)
$$;
-- New restrictive predicate ONLY; never OR with legacy content gates.
-- Explicit actor variant is postgres-internal; verified server caller separately
-- proves supplied actor and recipient before use.
CREATE FUNCTION hoopcheck_follow_private.social_access_for(p_viewer uuid,p_owner uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN NOT public.hoopcheck_account_privacy_policy_active() THEN true
 WHEN NOT hoopcheck_follow_private.available(p_owner) THEN false
 WHEN p_viewer IS NULL THEN hoopcheck_follow_private.mode_for(p_owner)='public'
 WHEN NOT hoopcheck_follow_private.available(p_viewer) OR hoopcheck_follow_private.blocked(p_viewer,p_owner) THEN false
 WHEN p_viewer=p_owner OR hoopcheck_follow_private.mode_for(p_owner)='public' THEN true
 ELSE hoopcheck_follow_private.accepted(p_viewer,p_owner) END
$$;
CREATE FUNCTION private.hoopcheck_can_view_social_owner(p_owner uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN NOT public.hoopcheck_account_privacy_policy_active() THEN true
 WHEN auth.uid() IS NOT NULL AND NOT hoopcheck_follow_private.caller_ok() THEN false
 WHEN auth.uid() IS NULL AND coalesce(auth.jwt()->>'role','anon')<>'anon' THEN false
 ELSE hoopcheck_follow_private.social_access_for(auth.uid(),p_owner) END
$$;
CREATE FUNCTION private.hoopcheck_follow_owner_is_public(p_owner uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT NOT public.hoopcheck_account_privacy_policy_active() OR (hoopcheck_follow_private.available(p_owner) AND hoopcheck_follow_private.mode_for(p_owner)='public')
$$;
CREATE FUNCTION public.hoopcheck_follow_owner_is_public(p_owner uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT auth.jwt()->>'role'='service_role' AND private.hoopcheck_follow_owner_is_public(p_owner)
$$;
REVOKE ALL ON FUNCTION private.hoopcheck_can_view_social_owner(uuid),private.hoopcheck_follow_owner_is_public(uuid),
 public.hoopcheck_follow_owner_is_public(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hoopcheck_can_view_social_owner(uuid) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.hoopcheck_follow_owner_is_public(uuid) TO service_role;
CREATE FUNCTION hoopcheck_follow_private.known_target(p_viewer uuid,p_owner uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(hoopcheck_follow_private.available(p_owner)
 AND (p_viewer IS NULL OR (hoopcheck_follow_private.available(p_viewer) AND NOT hoopcheck_follow_private.blocked(p_viewer,p_owner)))
 AND (p_viewer=p_owner OR EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_owner AND p.profile_visibility='public')
 OR hoopcheck_follow_private.accepted(p_viewer,p_owner)
 OR EXISTS(SELECT 1 FROM hoopcheck_follow_private.requests r WHERE
 (r.requester_id=p_viewer AND r.owner_id=p_owner) OR (r.owner_id=p_viewer AND r.requester_id=p_owner))),false)
$$;
CREATE FUNCTION hoopcheck_follow_private.relation_for(p_viewer uuid,p_owner uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN hoopcheck_follow_private.accepted(p_viewer,p_owner) THEN 'following'
 WHEN EXISTS(SELECT 1 FROM hoopcheck_follow_private.requests r WHERE r.owner_id=p_owner AND r.requester_id=p_viewer) THEN 'requested'
 ELSE 'none' END
$$;
CREATE FUNCTION hoopcheck_follow_private.pending_count(p_owner uuid) RETURNS bigint LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT count(*) FROM hoopcheck_follow_private.requests r WHERE r.owner_id=p_owner
 AND hoopcheck_follow_private.available(r.requester_id) AND NOT hoopcheck_follow_private.blocked(p_owner,r.requester_id)
$$;
CREATE FUNCTION hoopcheck_follow_private.future_edge_type(p_owner uuid) RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE p.account_type WHEN 'player' THEN 'player' WHEN 'fan' THEN 'fan' ELSE 'account' END FROM public.profiles p WHERE p.id=p_owner AND p.account_type IS NOT NULL
$$;
CREATE FUNCTION hoopcheck_follow_private.insert_accepted(p_requester uuid,p_owner uuid) RETURNS boolean LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 DECLARE t text; n bigint;
 BEGIN
 IF p_requester=p_owner OR NOT hoopcheck_follow_private.available(p_requester) OR NOT hoopcheck_follow_private.available(p_owner)
 OR hoopcheck_follow_private.blocked(p_requester,p_owner) THEN RAISE EXCEPTION 'Follow pair held'; END IF;
 IF hoopcheck_follow_private.accepted(p_requester,p_owner) THEN RETURN false; END IF;
 t:=hoopcheck_follow_private.future_edge_type(p_owner);
 IF t IS NULL THEN RAISE EXCEPTION 'Follow target held'; END IF;
 INSERT INTO public.follow_relationships(follower_id,target_type,target_id) VALUES(p_requester,t,p_owner)
 ON CONFLICT(follower_id,target_type,target_id) DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n>0;
 END
$$;
-- Existing raw own preferences stay writable; identity and account-edge writes
-- route only through trusted RPC while active. Default-dark legacy paths intact.
CREATE FUNCTION hoopcheck_follow_private.guard_follow_write() RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY INVOKER SET search_path='' AS $$
 DECLARE active boolean:=public.hoopcheck_account_privacy_policy_active();
 BEGIN
 IF TG_OP='INSERT' THEN
  IF NEW.target_type='account' AND NOT public.hoopcheck_account_privacy_enabled() THEN RAISE EXCEPTION 'Account follows held'; END IF;
  IF active AND NEW.target_type IN ('player','fan','account') AND current_user<>'postgres' THEN RAISE EXCEPTION 'Account follow requires RPC'; END IF;
 ELSIF TG_OP='DELETE' THEN
  IF active AND OLD.target_type IN ('player','fan','account') AND current_user<>'postgres' THEN RAISE EXCEPTION 'Account unfollow requires RPC'; END IF;
  RETURN OLD;
 ELSE
  IF NEW.target_type='account' AND NOT public.hoopcheck_account_privacy_enabled() THEN RAISE EXCEPTION 'Account follows held'; END IF;
  IF active AND (OLD.target_type IN ('player','fan','account') OR NEW.target_type IN ('player','fan','account'))
  AND (NEW.id IS DISTINCT FROM OLD.id OR NEW.follower_id IS DISTINCT FROM OLD.follower_id OR NEW.target_type IS DISTINCT FROM OLD.target_type
   OR NEW.target_id IS DISTINCT FROM OLD.target_id OR NEW.created_at IS DISTINCT FROM OLD.created_at)
  THEN RAISE EXCEPTION 'Account follow identity immutable'; END IF;
 END IF;
 RETURN NEW;
 END
$$;
CREATE FUNCTION hoopcheck_follow_private.block_insert_cleanup() RETURNS trigger LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 BEGIN
 IF public.hoopcheck_account_privacy_policy_active() THEN
 DELETE FROM hoopcheck_follow_private.requests WHERE (owner_id=NEW.blocker_id AND requester_id=NEW.blocked_id) OR (owner_id=NEW.blocked_id AND requester_id=NEW.blocker_id);
 DELETE FROM public.follow_relationships WHERE target_type IN ('player','fan','account') AND
 ((follower_id=NEW.blocker_id AND target_id=NEW.blocked_id) OR (follower_id=NEW.blocked_id AND target_id=NEW.blocker_id));
 END IF;
 RETURN NEW;
 END
$$;
CREATE TRIGGER follow_privacy_serial_follow BEFORE INSERT OR UPDATE OR DELETE ON public.follow_relationships FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_follow_private.lock_graph_trigger();
CREATE TRIGGER follow_privacy_guard_follow BEFORE INSERT OR UPDATE OR DELETE ON public.follow_relationships FOR EACH ROW EXECUTE FUNCTION hoopcheck_follow_private.guard_follow_write();
CREATE TRIGGER follow_privacy_serial_block BEFORE INSERT OR UPDATE OR DELETE ON public.user_blocks FOR EACH STATEMENT EXECUTE FUNCTION hoopcheck_follow_private.lock_graph_trigger();
CREATE TRIGGER follow_privacy_cleanup_block AFTER INSERT OR UPDATE ON public.user_blocks FOR EACH ROW EXECUTE FUNCTION hoopcheck_follow_private.block_insert_cleanup();

CREATE FUNCTION public.public_follow_account_view(p_target_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
 DECLARE uid uuid:=auth.uid(); followers_count bigint; following_count bigint; posts_count bigint;
 BEGIN
 IF NOT public.hoopcheck_account_privacy_enabled() THEN RETURN jsonb_build_object('enabled',false,'status','held','target_mode',NULL,'relationship',NULL,'content_allowed',false,'followers_count',NULL,'following_count',NULL,'posts_count',NULL); END IF;
 IF (uid IS NOT NULL AND NOT hoopcheck_follow_private.caller_ok()) OR (uid IS NULL AND coalesce(auth.jwt()->>'role','anon')<>'anon')
 OR NOT hoopcheck_follow_private.known_target(uid,p_target_id) THEN
 RETURN jsonb_build_object('enabled',true,'status','unavailable','target_mode',NULL,'relationship',NULL,'content_allowed',false,'followers_count',NULL,'following_count',NULL,'posts_count',NULL);
 END IF;
 IF uid IS NOT NULL AND (uid=p_target_id OR EXISTS(SELECT 1 FROM public.profiles p WHERE p.id=p_target_id AND p.profile_visibility='public')) THEN
 followers_count:=public.get_follow_count(hoopcheck_follow_private.future_edge_type(p_target_id),p_target_id);
 following_count:=public.get_public_following_count(p_target_id);
 IF EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_follow_private.eligible_published_posts_count(uuid)')
 AND pg_get_userbyid(p.proowner)='postgres' AND NOT has_function_privilege('authenticated',p.oid,'EXECUTE')
 AND NOT has_function_privilege('anon',p.oid,'EXECUTE') AND NOT has_function_privilege('service_role',p.oid,'EXECUTE'))
 THEN EXECUTE 'SELECT hoopcheck_follow_private.eligible_published_posts_count($1)' INTO posts_count USING p_target_id; END IF;
 END IF;
 RETURN jsonb_build_object('enabled',true,'status','ok','target_mode',hoopcheck_follow_private.mode_for(p_target_id),
 'relationship',CASE WHEN uid IS NULL THEN 'none' ELSE hoopcheck_follow_private.relation_for(uid,p_target_id) END,
 'content_allowed',hoopcheck_follow_private.social_access_for(uid,p_target_id),'followers_count',followers_count,'following_count',following_count,'posts_count',posts_count);
 END
$$;
CREATE FUNCTION public.my_follow_relationship(p_target_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
 BEGIN
 IF NOT public.hoopcheck_account_privacy_enabled() THEN RETURN jsonb_build_object('enabled',false,'status','held','target_mode',NULL,'relationship',NULL); END IF;
 IF NOT hoopcheck_follow_private.caller_ok() THEN RETURN jsonb_build_object('enabled',true,'status','unavailable','target_mode',NULL,'relationship',NULL); END IF;
 RETURN public.public_follow_account_view(p_target_id);
 END
$$;
CREATE FUNCTION hoopcheck_follow_private.action_denial(p_status text,p_enabled boolean) RETURNS jsonb LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT jsonb_build_object('enabled',p_enabled,'status',p_status,'target_mode',NULL,'relationship',NULL,'pending_count',NULL,'changed',false)
$$;
CREATE FUNCTION hoopcheck_follow_private.approve_all_owned(p_owner uuid) RETURNS bigint LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 DECLARE r record; n bigint;
 BEGIN
 IF EXISTS(SELECT 1 FROM hoopcheck_follow_private.requests WHERE owner_id=p_owner
 AND (NOT hoopcheck_follow_private.available(requester_id) OR hoopcheck_follow_private.blocked(p_owner,requester_id))) THEN RETURN NULL; END IF;
 FOR r IN SELECT requester_id FROM hoopcheck_follow_private.requests WHERE owner_id=p_owner ORDER BY requester_id LOOP
 PERFORM hoopcheck_follow_private.insert_accepted(r.requester_id,p_owner);
 END LOOP;
 DELETE FROM hoopcheck_follow_private.requests WHERE owner_id=p_owner;
 GET DIAGNOSTICS n=ROW_COUNT; RETURN n;
 END
$$;
CREATE FUNCTION public.change_follow_relationship(p_target_id uuid,p_action text) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 DECLARE uid uuid:=auth.uid(); changed boolean:=false; n bigint; result jsonb;
 BEGIN
 IF NOT public.hoopcheck_account_privacy_enabled() THEN RETURN hoopcheck_follow_private.action_denial('held',false); END IF;
 PERFORM hoopcheck_follow_private.lock_graph();
 IF NOT public.hoopcheck_account_privacy_enabled() THEN RETURN hoopcheck_follow_private.action_denial('held',false); END IF;
 IF NOT hoopcheck_follow_private.caller_ok() OR p_action IS NULL OR p_action NOT IN ('follow','withdraw','unfollow','approve','decline','approve_all')
 OR (p_action='approve_all' AND p_target_id IS NOT NULL) OR (p_action<>'approve_all' AND (p_target_id IS NULL OR p_target_id=uid))
 THEN RETURN hoopcheck_follow_private.action_denial('unavailable',true); END IF;
 IF p_action='approve_all' THEN
 n:=hoopcheck_follow_private.approve_all_owned(uid);
 IF n IS NULL THEN RETURN hoopcheck_follow_private.action_denial('unavailable',true); END IF;
 RETURN jsonb_build_object('enabled',true,'status','ok','target_mode',hoopcheck_follow_private.mode_for(uid),'relationship','none','pending_count',0,'changed',n>0);
 END IF;
 IF p_action='withdraw' THEN DELETE FROM hoopcheck_follow_private.requests WHERE requester_id=uid AND owner_id=p_target_id;
 GET DIAGNOSTICS n=ROW_COUNT; changed:=n>0;
 ELSIF p_action='unfollow' THEN DELETE FROM public.follow_relationships WHERE follower_id=uid AND target_id=p_target_id AND target_type IN ('player','fan','account');
 GET DIAGNOSTICS n=ROW_COUNT; changed:=n>0;
 ELSIF p_action='decline' THEN DELETE FROM hoopcheck_follow_private.requests WHERE owner_id=uid AND requester_id=p_target_id;
 GET DIAGNOSTICS n=ROW_COUNT; changed:=n>0;
 ELSIF p_action='approve' THEN
 IF NOT EXISTS(SELECT 1 FROM hoopcheck_follow_private.requests WHERE owner_id=uid AND requester_id=p_target_id) THEN
 IF NOT hoopcheck_follow_private.accepted(p_target_id,uid) THEN RETURN hoopcheck_follow_private.action_denial('unavailable',true); END IF;
 ELSIF NOT hoopcheck_follow_private.available(p_target_id) OR hoopcheck_follow_private.blocked(uid,p_target_id) THEN RETURN hoopcheck_follow_private.action_denial('unavailable',true);
 ELSE PERFORM hoopcheck_follow_private.insert_accepted(p_target_id,uid); DELETE FROM hoopcheck_follow_private.requests WHERE owner_id=uid AND requester_id=p_target_id; changed:=true; END IF;
 ELSE
 IF NOT hoopcheck_follow_private.known_target(uid,p_target_id) THEN RETURN hoopcheck_follow_private.action_denial('unavailable',true); END IF;
 IF NOT hoopcheck_follow_private.accepted(uid,p_target_id) THEN
 IF hoopcheck_follow_private.mode_for(p_target_id)='private' THEN INSERT INTO hoopcheck_follow_private.requests(owner_id,requester_id) VALUES(p_target_id,uid) ON CONFLICT DO NOTHING;
 GET DIAGNOSTICS n=ROW_COUNT; changed:=n>0;
 ELSE changed:=hoopcheck_follow_private.insert_accepted(uid,p_target_id); DELETE FROM hoopcheck_follow_private.requests WHERE owner_id=p_target_id AND requester_id=uid; END IF;
 END IF;
 END IF;
 IF p_action IN ('approve','decline') THEN RETURN jsonb_build_object('enabled',true,'status','ok','target_mode',hoopcheck_follow_private.mode_for(uid),
 'relationship',CASE WHEN hoopcheck_follow_private.accepted(p_target_id,uid) THEN 'following' ELSE 'none' END,
 'pending_count',hoopcheck_follow_private.pending_count(uid),'changed',changed); END IF;
 result:=public.my_follow_relationship(p_target_id);
 IF changed AND p_action IN ('withdraw','unfollow') AND result->>'status'='unavailable' THEN
 result:=jsonb_build_object('enabled',true,'status','ok','target_mode',NULL,'relationship','none','content_allowed',false);
 END IF;
 RETURN result||jsonb_build_object('pending_count',hoopcheck_follow_private.pending_count(uid),'changed',changed);
 END
$$;
CREATE FUNCTION public.my_follow_account_mode(p_mode text DEFAULT NULL,p_confirm_auto_approve boolean DEFAULT false) RETURNS jsonb LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path='' AS $$
 DECLARE uid uuid:=auth.uid(); old_mode text; pending bigint; n bigint; ready boolean:=false;
 BEGIN
 IF NOT public.hoopcheck_account_privacy_enabled() THEN RETURN jsonb_build_object('enabled',false,'status','held','mode',NULL,'pending_count',NULL); END IF;
 PERFORM hoopcheck_follow_private.lock_graph();
 IF NOT public.hoopcheck_account_privacy_enabled() THEN RETURN jsonb_build_object('enabled',false,'status','held','mode',NULL,'pending_count',NULL); END IF;
 IF NOT hoopcheck_follow_private.caller_ok() OR (p_mode IS NOT NULL AND p_mode NOT IN ('public','private'))
 THEN RETURN jsonb_build_object('enabled',true,'status','unavailable','mode',NULL,'pending_count',NULL); END IF;
 old_mode:=hoopcheck_follow_private.mode_for(uid); pending:=hoopcheck_follow_private.pending_count(uid);
 IF p_mode IS NULL OR p_mode=old_mode THEN RETURN jsonb_build_object('enabled',true,'status','ok','mode',old_mode,'pending_count',pending); END IF;
 IF p_mode='private' THEN
 -- Exact canonical consume helper must be reviewed with the companion content
 -- candidate. No readiness-only shortcut; transaction rollback restores receipt.
 IF EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure('hoopcheck_follow_private.consume_private_transition_media(uuid)')
 AND pg_get_userbyid(p.proowner)='postgres' AND p.prokind='f' AND p.prorettype='boolean'::regtype
 AND p.provolatile='v' AND p.prosecdef AND p.proconfig=ARRAY['search_path=""']
 AND md5(pg_get_functiondef(p.oid))='0da14ee5863b0b993857e3f308747411'
 AND NOT EXISTS(SELECT 1 FROM aclexplode(coalesce(p.proacl,acldefault('f',p.proowner))) a WHERE a.grantee<>p.proowner))
 THEN EXECUTE 'SELECT hoopcheck_follow_private.consume_private_transition_media($1)' INTO ready USING uid; END IF;
 IF ready IS DISTINCT FROM true THEN RETURN jsonb_build_object('enabled',true,'status','held','mode',NULL,'pending_count',NULL); END IF;
 ELSE
 IF p_confirm_auto_approve IS DISTINCT FROM true THEN RETURN jsonb_build_object('enabled',true,'status','confirmation_required','mode',old_mode,'pending_count',pending); END IF;
 n:=hoopcheck_follow_private.approve_all_owned(uid);
 IF n IS NULL THEN RETURN jsonb_build_object('enabled',true,'status','unavailable','mode',NULL,'pending_count',NULL); END IF;
 pending:=0;
 END IF;
 INSERT INTO hoopcheck_follow_private.account_modes(owner_id,mode) VALUES(uid,p_mode) ON CONFLICT(owner_id) DO UPDATE SET mode=excluded.mode,updated_at=now();
 RETURN jsonb_build_object('enabled',true,'status','ok','mode',p_mode,'pending_count',pending);
 END
$$;
CREATE FUNCTION public.my_follow_requests(p_limit integer DEFAULT 50,p_after timestamptz DEFAULT NULL,p_after_id uuid DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
 DECLARE uid uuid:=auth.uid(); rows jsonb; more boolean;
 BEGIN
 IF NOT public.hoopcheck_account_privacy_enabled() THEN RETURN jsonb_build_object('enabled',false,'status','held','rows','[]'::jsonb,'pending_count',NULL,'has_more',false); END IF;
 IF NOT hoopcheck_follow_private.caller_ok() OR p_limit IS NULL OR p_limit<1 OR p_limit>100 OR (p_after IS NULL)<>(p_after_id IS NULL)
 THEN RETURN jsonb_build_object('enabled',true,'status','unavailable','rows','[]'::jsonb,'pending_count',NULL,'has_more',false); END IF;
 WITH found AS (
 SELECT r.requester_id,r.requested_at,CASE WHEN p.profile_visibility='public' THEN p.display_name ELSE NULL END AS display_name,
 CASE WHEN p.profile_visibility='public' THEN p.account_type ELSE NULL END AS account_type,
 CASE WHEN p.profile_visibility='public' AND p.avatar_moderation_status='approved' THEN p.avatar_url ELSE NULL END AS avatar_url
 FROM hoopcheck_follow_private.requests r JOIN public.profiles p ON p.id=r.requester_id
 WHERE r.owner_id=uid AND hoopcheck_follow_private.available(r.requester_id) AND NOT hoopcheck_follow_private.blocked(uid,r.requester_id)
 AND (p_after IS NULL OR (r.requested_at,r.requester_id)<(p_after,p_after_id))
 ORDER BY r.requested_at DESC,r.requester_id DESC LIMIT p_limit+1
 ),page AS(SELECT * FROM found ORDER BY requested_at DESC,requester_id DESC LIMIT p_limit)
 SELECT coalesce((SELECT jsonb_agg(to_jsonb(page) ORDER BY requested_at DESC,requester_id DESC) FROM page),'[]'::jsonb),(SELECT count(*)>p_limit FROM found) INTO rows,more;
 RETURN jsonb_build_object('enabled',true,'status','ok','rows',rows,'pending_count',hoopcheck_follow_private.pending_count(uid),'has_more',more);
 END
$$;
CREATE FUNCTION hoopcheck_follow_private.graph_row_visible(p_viewer uuid,p_graph_owner uuid,p_row_owner uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT CASE WHEN NOT public.hoopcheck_account_privacy_policy_active() THEN true
 WHEN p_viewer IS NOT NULL AND NOT hoopcheck_follow_private.caller_ok() THEN false
 WHEN p_viewer IS NULL AND coalesce(auth.jwt()->>'role','anon')<>'anon' THEN false
 WHEN p_graph_owner IS NOT NULL AND NOT hoopcheck_follow_private.social_access_for(p_viewer,p_graph_owner) THEN false
 WHEN p_row_owner IS NOT NULL AND (NOT hoopcheck_follow_private.available(p_row_owner)
 OR (p_viewer IS NOT NULL AND hoopcheck_follow_private.blocked(p_viewer,p_row_owner))
 OR (p_graph_owner IS NOT NULL AND hoopcheck_follow_private.blocked(p_graph_owner,p_row_owner))) THEN false
 WHEN p_row_owner IS NULL OR (p_viewer IS NOT NULL AND p_viewer=p_graph_owner) THEN true
 ELSE hoopcheck_follow_private.mode_for(p_row_owner)='public' END
$$;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA hoopcheck_follow_private FROM PUBLIC,anon,authenticated,service_role;
REVOKE ALL ON FUNCTION public.public_follow_account_view(uuid),public.my_follow_relationship(uuid),public.change_follow_relationship(uuid,text),
 public.my_follow_account_mode(text,boolean),public.my_follow_requests(integer,timestamptz,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.public_follow_account_view(uuid) TO anon,authenticated;
GRANT EXECUTE ON FUNCTION public.my_follow_relationship(uuid),public.change_follow_relationship(uuid,text), public.my_follow_account_mode(text,boolean),public.my_follow_requests(integer,timestamptz,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.get_public_follow_list(
  p_mode text, p_target_type text DEFAULT NULL::text,
  p_target_id uuid DEFAULT NULL::uuid, p_user_id uuid DEFAULT NULL::uuid
)
RETURNS TABLE(id uuid, target_type text, target_id uuid, display_name text,
              avatar_url text, account_type text, player_verified boolean)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO ''
AS $function$
  SELECT
    CASE WHEN p_mode = 'followers' THEN follower.id ELSE fr.target_id END,
    fr.target_type, fr.target_id,
    CASE WHEN p_mode = 'followers' THEN follower.display_name
      WHEN fr.target_type IN ('player','fan','account') THEN target_profile.display_name
      WHEN fr.target_type = 'team' THEN coalesce(team.name,womens_team.name)
      ELSE NULL END,
    CASE WHEN NOT public.hoopcheck_account_privacy_policy_active() THEN
      CASE WHEN p_mode = 'followers' THEN follower.avatar_url ELSE coalesce(target_profile.avatar_url,team.logo_url,womens_team.logo_url) END
      WHEN p_mode='followers' THEN CASE WHEN follower.avatar_moderation_status='approved' THEN follower.avatar_url ELSE NULL END
      WHEN fr.target_type IN ('player','fan','account') THEN CASE WHEN target_profile.avatar_moderation_status='approved' THEN target_profile.avatar_url ELSE NULL END
      ELSE coalesce(team.logo_url,womens_team.logo_url) END,
    CASE WHEN p_mode = 'followers' THEN follower.account_type ELSE target_profile.account_type END,
    CASE WHEN p_mode = 'followers' THEN coalesce(follower.player_verified,false)
      ELSE coalesce(target_profile.player_verified,false) END
  FROM public.follow_relationships fr
  LEFT JOIN public.profiles follower ON follower.id = fr.follower_id
  LEFT JOIN public.profiles target_profile ON fr.target_type IN ('player','fan','account') AND target_profile.id=fr.target_id
  LEFT JOIN public.teams team ON fr.target_type='team' AND team.id=fr.target_id
  LEFT JOIN public.womens_teams womens_team ON fr.target_type='team' AND womens_team.id=fr.target_id
  WHERE (
    (p_mode='followers' AND fr.target_id=p_target_id AND (fr.target_type=p_target_type OR
      (public.hoopcheck_account_privacy_enabled() AND p_target_type IN ('player','fan','account') AND fr.target_type IN ('player','fan','account'))))
    OR (p_mode='following' AND fr.follower_id=p_user_id
      AND (auth.uid()=p_user_id OR follower.profile_visibility='public'))
  )
  AND (
    (p_mode='followers' AND follower.profile_visibility='public')
    OR (p_mode='following' AND (fr.target_type='team'
      OR target_profile.profile_visibility='public' OR target_profile.id=auth.uid()))
  )
  AND (
    p_mode <> 'followers'
    OR p_target_type='team'
    OR (p_target_type IN ('player','fan','account') AND EXISTS (
      SELECT 1 FROM public.profiles requested
      WHERE requested.id=p_target_id
        AND (requested.profile_visibility='public' OR requested.id=auth.uid())
    ))
  )
  AND (fr.target_type<>'account' OR public.hoopcheck_account_privacy_enabled())
  AND hoopcheck_follow_private.graph_row_visible(auth.uid(),
   CASE WHEN p_mode='followers' AND p_target_type IN ('player','fan','account') THEN p_target_id WHEN p_mode='following' THEN p_user_id ELSE NULL END,
   CASE WHEN p_mode='followers' THEN fr.follower_id WHEN p_mode='following' AND fr.target_type IN ('player','fan','account') THEN fr.target_id ELSE NULL END)
  AND (NOT public.hoopcheck_account_privacy_policy_active() OR fr.target_type NOT IN ('player','fan','account')
   OR NOT EXISTS(SELECT 1 FROM public.follow_relationships d WHERE d.follower_id=fr.follower_id AND d.target_id=fr.target_id
   AND d.target_type IN ('player','fan','account') AND (d.created_at,d.id)<(fr.created_at,fr.id)
   AND (p_mode='following' OR public.hoopcheck_account_privacy_enabled() OR d.target_type=p_target_type)
   AND (d.target_type<>'account' OR public.hoopcheck_account_privacy_enabled())))
  ORDER BY fr.created_at DESC;
$function$;

CREATE OR REPLACE FUNCTION public.get_follow_count(p_target_type text, p_target_id uuid)
RETURNS bigint
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $function$
  SELECT CASE WHEN public.hoopcheck_account_privacy_policy_active() AND p_target_type IN ('player','fan','account')
      THEN count(DISTINCT follow.follower_id)::bigint ELSE count(*)::bigint END
  FROM public.follow_relationships AS follow
  WHERE (follow.target_type=p_target_type OR (public.hoopcheck_account_privacy_policy_active() AND p_target_type IN ('player','fan','account') AND follow.target_type IN ('player','fan','account')))
    AND follow.target_id = p_target_id
    AND (
      p_target_type NOT IN ('player', 'fan', 'account')
      OR EXISTS (
        SELECT 1 FROM public.profiles AS target
        WHERE target.id = p_target_id
          AND (target.profile_visibility = 'public' OR target.id = (SELECT auth.uid()))
      )
    )
    AND (follow.target_type<>'account' OR public.hoopcheck_account_privacy_policy_active())
    AND (NOT public.hoopcheck_account_privacy_policy_active() OR p_target_type NOT IN ('player','fan','account')
      OR hoopcheck_follow_private.known_target(auth.uid(),p_target_id))
    AND (NOT public.hoopcheck_account_privacy_policy_active() OR
      (hoopcheck_follow_private.available(follow.follower_id) AND
       (p_target_type NOT IN ('player','fan','account') OR NOT hoopcheck_follow_private.blocked(follow.follower_id,p_target_id))))
    AND (NOT public.hoopcheck_account_privacy_policy_active() OR auth.uid() IS NULL OR
      (hoopcheck_follow_private.caller_ok() AND NOT hoopcheck_follow_private.blocked(auth.uid(),follow.follower_id)));
$function$;

CREATE OR REPLACE FUNCTION public.get_public_following_count(p_user_id uuid)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select CASE WHEN public.hoopcheck_account_privacy_policy_active() THEN
 count(DISTINCT (CASE WHEN fr.target_type IN ('player','fan','account') THEN 'profile' ELSE fr.target_type END,fr.target_id)) ELSE count(*) END
  from public.follow_relationships fr
  left join public.profiles owner_profile on owner_profile.id = p_user_id
  left join public.profiles target_profile on fr.target_type in ('player','fan','account') and target_profile.id = fr.target_id
  where fr.follower_id = p_user_id
    and (auth.uid() = p_user_id or owner_profile.profile_visibility = 'public')
    and (
      auth.uid() = p_user_id
      or fr.target_type = 'team'
      or target_profile.profile_visibility = 'public'
    )
    AND (fr.target_type<>'account' OR public.hoopcheck_account_privacy_policy_active())
    AND (NOT public.hoopcheck_account_privacy_policy_active() OR hoopcheck_follow_private.known_target(auth.uid(),p_user_id))
    AND (NOT public.hoopcheck_account_privacy_policy_active() OR fr.target_type NOT IN ('player','fan','account')
      OR (hoopcheck_follow_private.available(fr.target_id) AND NOT hoopcheck_follow_private.blocked(p_user_id,fr.target_id)))
    AND (NOT public.hoopcheck_account_privacy_policy_active() OR auth.uid() IS NULL OR
      (hoopcheck_follow_private.caller_ok() AND (fr.target_type NOT IN ('player','fan','account') OR NOT hoopcheck_follow_private.blocked(auth.uid(),fr.target_id))));
$function$;

CREATE OR REPLACE FUNCTION public.get_shared_team_followers(p_team_id uuid)
 RETURNS TABLE(display_name text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select distinct follower.display_name
  from public.follow_relationships mine
  join public.follow_relationships team_follow
    on team_follow.follower_id = mine.target_id
   and team_follow.target_type = 'team'
   and team_follow.target_id = p_team_id
  join public.profiles follower on follower.id = mine.target_id
  where mine.follower_id = auth.uid()
    and mine.target_type = 'player'
    and follower.account_type = 'player'
    and follower.profile_visibility = 'public'
    and follower.moderation_status is distinct from 'suspended'
    and follower.display_name is not null
    and hoopcheck_follow_private.graph_row_visible(auth.uid(),NULL,follower.id)
  order by follower.display_name
  limit 3;
$function$;
-- Default-dark candidate; installation requires separate exact review.

ALTER FUNCTION public.get_follow_count(text,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_follow_count(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_follow_count(text,uuid) TO authenticated,service_role;
ALTER FUNCTION public.get_public_follow_list(text,text,uuid,uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_public_follow_list(text,text,uuid,uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_public_follow_list(text,text,uuid,uuid) TO anon,authenticated,service_role;
ALTER FUNCTION public.get_public_following_count(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_public_following_count(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_public_following_count(uuid) TO anon,authenticated,service_role;
ALTER FUNCTION public.get_shared_team_followers(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.get_shared_team_followers(uuid) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.get_shared_team_followers(uuid) TO authenticated,service_role;
DO $$
BEGIN
 IF to_regprocedure('hoopcheck_follow_private.lock_graph()') IS NULL OR
    to_regprocedure('public.hoopcheck_account_privacy_policy_active()') IS NULL OR
    to_regclass('hoopcheck_follow_private.account_modes') IS NULL THEN
   RAISE EXCEPTION 'Account privacy core prerequisites unavailable';
 END IF;
END $$;
CREATE TABLE hoopcheck_follow_private.media_transition_proofs(
 owner_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE RESTRICT,
 proof_id uuid UNIQUE NOT NULL,
 inventory_sha256 text NOT NULL CHECK (inventory_sha256 ~ '^[0-9a-f]{64}$'),
 verified_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL,
 old_lease_deadline timestamptz NOT NULL,
 public_bytes_absent boolean NOT NULL CHECK (public_bytes_absent),
 legacy_carriers_fenced boolean NOT NULL CHECK (legacy_carriers_fenced),
 media_writers_fenced boolean NOT NULL CHECK (media_writers_fenced),
 exact_versions_checked boolean NOT NULL CHECK (exact_versions_checked),
 consumed_at timestamptz,
 revoked_at timestamptz,
 CHECK (verified_at <= expires_at AND expires_at <= verified_at + interval '10 minutes'),
 CHECK (old_lease_deadline <= verified_at)
);
ALTER TABLE hoopcheck_follow_private.media_transition_proofs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_follow_private.media_transition_proofs FROM PUBLIC,anon,authenticated,service_role;
-- No app/service issuer, direct grants, automatic registration, or synthetic
-- proof issuance. Protected independent exact-inventory/absence/lease/writer
-- fencing must be designed and approved before any real row can be inserted.
CREATE FUNCTION hoopcheck_follow_private.consume_private_transition_media(p_owner uuid)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE used_id uuid;
BEGIN
 IF p_owner IS NULL THEN RETURN false; END IF;
 PERFORM hoopcheck_follow_private.lock_graph();
 UPDATE hoopcheck_follow_private.media_transition_proofs
 SET consumed_at=clock_timestamp()
 WHERE owner_id=p_owner
 AND consumed_at IS NULL AND revoked_at IS NULL
 AND verified_at<=clock_timestamp()
 AND expires_at>clock_timestamp()
 AND old_lease_deadline<=clock_timestamp()
 AND public_bytes_absent AND legacy_carriers_fenced AND media_writers_fenced AND exact_versions_checked
 RETURNING proof_id INTO used_id;
 RETURN used_id IS NOT NULL;
END;
$fn$;
ALTER FUNCTION hoopcheck_follow_private.consume_private_transition_media(uuid) OWNER TO postgres;
REVOKE ALL ON FUNCTION hoopcheck_follow_private.consume_private_transition_media(uuid) FROM PUBLIC,anon,authenticated,service_role;
-- A service signer may check the exact RLS-verified owner and approved carrier
-- only; this is a deny-only boundary, not authorization to sign arbitrary IDs.
CREATE FUNCTION public.hoopcheck_media_issue_allowed(p_owner uuid,p_legacy boolean)
RETURNS boolean
LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path=''
AS $fn$
DECLARE mode_value text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' OR p_owner IS NULL OR p_legacy IS NULL
 THEN RETURN false; END IF;
 PERFORM hoopcheck_follow_private.lock_graph();
 IF public.hoopcheck_account_privacy_policy_active() IS FALSE THEN RETURN true; END IF;
 IF public.hoopcheck_account_privacy_policy_active() IS DISTINCT FROM true OR NOT hoopcheck_follow_private.available(p_owner) THEN RETURN false; END IF;
 SELECT mode INTO mode_value FROM hoopcheck_follow_private.account_modes WHERE owner_id=p_owner;
 IF mode_value IS NOT NULL AND mode_value NOT IN ('public','private') THEN RETURN false; END IF;
 IF COALESCE(mode_value,'public')='private' AND p_legacy THEN RETURN false; END IF;
 -- Active proof means the owner is in a fenced transition until expiry/revoke.
 IF EXISTS (SELECT 1 FROM hoopcheck_follow_private.media_transition_proofs
 WHERE owner_id=p_owner AND consumed_at IS NULL AND revoked_at IS NULL AND expires_at>clock_timestamp())
 THEN RETURN false; END IF;
 RETURN true;
END;
$fn$;
ALTER FUNCTION public.hoopcheck_media_issue_allowed(uuid,boolean) OWNER TO postgres;
REVOKE ALL ON FUNCTION public.hoopcheck_media_issue_allowed(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION public.hoopcheck_media_issue_allowed(uuid,boolean) TO service_role;

DO $postimage$
BEGIN
 IF EXISTS(SELECT 1 FROM (VALUES
 ('hoopcheck_follow_private.accepted(uuid,uuid)','1a85e0e8f47df5f4997a176f509d3a3d','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.action_denial(text,boolean)','260675280a3215b5acc37dd90a73d7f4','{postgres=X/postgres}',false,'search_path=""'),
 ('hoopcheck_follow_private.approve_all_owned(uuid)','ab8cb20d07391dab3b5faad41b9acedb','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.available(uuid)','fb9e93e41c71465f4f9eb82aa3947074','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.block_insert_cleanup()','8bbd7c3cd66a5a58e87cbac6c980e3c1','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.blocked(uuid,uuid)','c45db512f8e8e0d3ee47af2feb19b7f1','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.caller_ok()','edb4afd2fa90e3058fafee67366aa0c3','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.consume_private_transition_media(uuid)','7f31437d6bc1ed03014e68c6379cb197','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.future_edge_type(uuid)','d452a58a1292f44cfbcd4734d9fc9ea7','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.graph_row_visible(uuid,uuid,uuid)','be783be101f3dd75d056a39bee36b548','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.guard_follow_write()','28bc632496b5cc41e9841bbd3305f0d7','{postgres=X/postgres}',false,'search_path=""'),
 ('hoopcheck_follow_private.insert_accepted(uuid,uuid)','f0a2d2105666eee05c39127021453aac','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.known_target(uuid,uuid)','728a31635e4218e6d2478e14a912cc10','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.latch_enabled()','1964d5ef032c72f443fc8ad4b527c734','{postgres=X/postgres}',false,'search_path=""'),
 ('hoopcheck_follow_private.lock_graph()','555cd031c018d35e788d961194d7139c','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.lock_graph_trigger()','6f57be0bbce641ea0dce1a14362cbaa4','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.mode_for(uuid)','76755148119c18a8c568d9b29d2b80a5','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.pending_count(uuid)','9673290cf12345a8c76031c88ac85f16','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.relation_for(uuid,uuid)','b97b969e70e3a03cc7fbec9da469392d','{postgres=X/postgres}',true,'search_path=""'),
 ('hoopcheck_follow_private.social_access_for(uuid,uuid)','9123a7ed54ef4ea0cdaf504eaa60127e','{postgres=X/postgres}',true,'search_path=""'),
 ('private.hoopcheck_can_view_social_owner(uuid)','edef30e2a1aed29edaf63cc422ad9a04','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres}',true,'search_path=""'),
 ('private.hoopcheck_follow_owner_is_public(uuid)','829b1f00f6eace0fa3f1c8f82c95f089','{postgres=X/postgres}',true,'search_path=""'),
 ('public.change_follow_relationship(uuid,text)','4ac1ec380580df79ff53cffb33f25b9c','{postgres=X/postgres,authenticated=X/postgres}',true,'search_path=""'),
 ('public.get_follow_count(text,uuid)','5a46ddd739b63c9a313b16d0052e27f0','{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}',true,'search_path=""'),
 ('public.get_public_follow_list(text,text,uuid,uuid)','f6f2a48c892d1433d82c6292f89a388b','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}',true,'search_path=""'),
 ('public.get_public_following_count(uuid)','84ecaa95c949d700bdb1a0622b3dd6ff','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}',true,'search_path=public'),
 ('public.get_shared_team_followers(uuid)','b051d88f75dde47841ef32949de94972','{postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}',true,'search_path=""'),
 ('public.hoopcheck_account_privacy_enabled()','4f6883f925b6f35e15bdd75db0bbfc52','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}',true,'search_path=""'),
 ('public.hoopcheck_account_privacy_policy_active()','6f6ec5a0e1acd9f83fc5296e5f549754','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres,service_role=X/postgres}',true,'search_path=""'),
 ('public.hoopcheck_follow_owner_is_public(uuid)','eea6923ffb6300d889b143f822bbdcde','{postgres=X/postgres,service_role=X/postgres}',true,'search_path=""'),
 ('public.hoopcheck_media_issue_allowed(uuid,boolean)','d7de7880f0cf0d74ff5cc62205a4d1e8','{postgres=X/postgres,service_role=X/postgres}',true,'search_path=""'),
 ('public.my_follow_account_mode(text,boolean)','c5d658751b61775bdd04332ee703f2ed','{postgres=X/postgres,authenticated=X/postgres}',true,'search_path=""'),
 ('public.my_follow_relationship(uuid)','f680f625aa1779df3baa7a828fe2c49e','{postgres=X/postgres,authenticated=X/postgres}',true,'search_path=""'),
 ('public.my_follow_requests(integer,timestamp with time zone,uuid)','369edd76f1e0d9966e152229cfe1c5c8','{postgres=X/postgres,authenticated=X/postgres}',true,'search_path=""'),
 ('public.public_follow_account_view(uuid)','827f8bba957196851c89c1dc341c9f5c','{postgres=X/postgres,anon=X/postgres,authenticated=X/postgres}',true,'search_path=""')
 ) x(signature,body_md5,acl,definer,search_path) WHERE NOT EXISTS(SELECT 1 FROM pg_proc p WHERE p.oid=to_regprocedure(x.signature) AND md5(p.prosrc)=x.body_md5 AND p.proacl::text=x.acl AND p.prosecdef=x.definer AND p.proconfig=ARRAY[x.search_path]::text[] AND pg_get_userbyid(p.proowner)='postgres')) THEN RAISE EXCEPTION 'Production function parity mismatch'; END IF;
 IF NOT (SELECT count(*)=1 AND bool_and(singleton AND NOT enabled AND NOT ever_enabled) FROM hoopcheck_follow_private.config) OR EXISTS(SELECT 1 FROM hoopcheck_follow_private.account_modes) OR EXISTS(SELECT 1 FROM hoopcheck_follow_private.requests) OR EXISTS(SELECT 1 FROM hoopcheck_follow_private.media_transition_proofs) OR public.hoopcheck_account_privacy_policy_active() IS DISTINCT FROM false
 THEN RAISE EXCEPTION 'Non-dormant privacy state'; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_constraint WHERE conrelid=to_regclass('public.follow_relationships') AND conname='follow_relationships_no_self' AND convalidated) THEN RAISE EXCEPTION 'Validated preexisting constraint weakened'; END IF;
END $postimage$;
ROLLBACK;
