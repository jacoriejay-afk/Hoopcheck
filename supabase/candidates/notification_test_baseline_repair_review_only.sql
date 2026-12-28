-- REVIEW ONLY: exact Test baseline repair, no live installation authority.
-- Requires exclusive Test handoff and independent protected review before any adapted execution.
-- No provider, user data, activation, builds, scheduler, or production. Terminal rollback.
-- Canonical same-body DM/post16 definitions and #1740 mute-corrected push definition.
-- Legacy Feed author/post from existing receipt fixture; ancestry and policy from
-- 20261114130000_hoopfeed_organization; old permissive policies from
-- 20261111233000_unify_hoopfeed_read_and_checks_rls; comment block from existing post16 candidate.
BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
DO $entry$
BEGIN
 IF current_user <> 'postgres'
 OR to_regnamespace('hoopcheck_follow_private') IS NOT NULL
 OR to_regprocedure('private.hoopfeed_can_read_post_author(uuid,boolean)') IS NOT NULL
 OR to_regprocedure('private.hoopcheck_content_owner_allowed(uuid)') IS NOT NULL
 OR to_regprocedure('public.hoopcheck_account_privacy_policy_active()') IS NOT NULL
 OR to_regprocedure('public.hoopcheck_account_privacy_enabled()') IS NOT NULL
 OR to_regclass('hoop_dm_private.notice_config') IS NOT NULL
 OR to_regclass('hoopcheck_push_private.dm2_config') IS NOT NULL
 OR to_regnamespace('hoopfeed_text_receipt_private') IS NOT NULL
 OR to_regnamespace('hoopfeed_check_alert_private') IS NOT NULL
 OR to_regnamespace('hoopfeed_comment_alert_private') IS NOT NULL
 OR NOT EXISTS (SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS (SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND enabled IS FALSE)
 OR EXISTS (SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>now())
 OR EXISTS (SELECT FROM public.notifications)
 OR NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications'
   AND policyname='isolated_conversation_only' AND permissive='RESTRICTIVE' AND cmd='ALL'
   AND roles=ARRAY['authenticated'::name] AND md5(coalesce(qual,'')||coalesce(with_check,''))='fc86d64050e8ec5c2064d84aaea03d1e')
 OR EXISTS (SELECT FROM (VALUES
 ('hoop_dm_private.actor()','dcbf3c53ecc27e6df6bb8d749ea3ad22','682eabd96440f390ff0abe748bb17f78',false,'s','{postgres=X/postgres}'),
 ('hoop_dm_private.member_ok(uuid)','b3b39e32c3edd93518cd6ec4f0697014','93db46884d1303b4b7908fed9f843c60',false,'s','{postgres=X/postgres}'),
 ('hoop_dm_private.blocked(uuid,uuid)','3cea672e47f1b9c0e36a7804b8084aab','56fbc838343aced128545e722594a1ee',false,'s','{postgres=X/postgres}'),
 ('hoop_dm_private.peer(uuid,uuid,boolean)','a77a1c4cf7943f22f943bcae8fe911d7','9414b8b311d4a7943272002be1c8f6ce',false,'s','{postgres=X/postgres}'),
 ('hoop_dm_private.pair_lock(uuid,uuid)','35d7036e295da04af7802f6a8246487f','7fd6a705ba035923fdf9429d310c03f6',false,'v','{postgres=X/postgres}'),
 ('private.post16_account_interaction_allowed(uuid)','77e94576e9f26a1e16fc921a945acb0e','b5d9e7a4e1fb4f3829631f5416a29b30',true,'s','{postgres=X/postgres,authenticated=X/postgres}'),
 ('hoopcheck_push_private.eligible(uuid,uuid,uuid)','f23f9e52642be808c90f2db7d8a32b18','e06a6a425ad2c117f066443776aedb16',false,'s','{postgres=X/postgres}'),
 ('private.hoopfeed_can_read_author(uuid)','7f2721560de03908e105bc109312a6d2','bae8073c15898b246d1edf738d6d77d5',true,'s','{postgres=X/postgres,authenticated=X/postgres}'),
 ('private.hoopfeed_can_read_reshare_source(uuid)','f048a438207cd98bec2acd5c04091a67','c92309a7fbffb877f11d93739683265b',true,'s','{postgres=X/postgres,authenticated=X/postgres}')
 ) v(fn,body_hash,definition_hash,definer,volatility,acl)
 WHERE NOT EXISTS (SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(v.fn)
   AND md5(p.prosrc)=v.body_hash AND md5(pg_get_functiondef(p.oid))=v.definition_hash
   AND p.proowner='postgres'::regrole AND p.prosecdef=v.definer AND p.provolatile::text=v.volatility
   AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text=v.acl))
 OR EXISTS (SELECT FROM (VALUES
 ('feed_posts','player experience feed read','d87c3e900bfbeb1df5512d28d2239b0b','PERMISSIVE'),
 ('feed_post_comments','player feed comments read','7b62efff71ae8278f8cad272eeeb80c6','PERMISSIVE'),
 ('feed_posts','unified hoopfeed approved posts read','8f156d498d94237f8a9968d04f8e509e','PERMISSIVE'),
 ('feed_posts','reviewed_story_video_read_guard','e4b2fa2647f13c720796d173c7817d30','RESTRICTIVE'),
 ('feed_posts','eligible community photo stories read','cdb15a8163fa0de9aa27ddf8adb4c50a','PERMISSIVE'),
 ('feed_post_comments','unified hoopfeed comments read','f82d1b8c1b301e02321cab5bb7ba7816','PERMISSIVE')
 ) v(rel,policy,digest,mode) WHERE NOT EXISTS (
 SELECT FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=v.rel AND p.policyname=v.policy
 AND p.cmd='SELECT' AND p.permissive=v.mode AND md5(coalesce(p.qual,'')||coalesce(p.with_check,''))=v.digest))
 OR EXISTS (SELECT FROM pg_policies WHERE schemaname='public' AND tablename='feed_post_comments'
 AND policyname='post16_feed_comment_block_guard')
 OR EXISTS (SELECT FROM (VALUES ('feed_posts'),('feed_post_comments')) v(rel)
 WHERE NOT EXISTS(SELECT FROM pg_policies p WHERE p.schemaname='public' AND p.tablename=v.rel
 AND p.policyname='hoopcheck_deletion_freeze' AND p.permissive='RESTRICTIVE' AND p.cmd='ALL'
 AND md5(coalesce(p.qual,'')||coalesce(p.with_check,''))='85eb96461b5bafa26751b073dc664ebb'))
 THEN RAISE EXCEPTION 'Exact isolated notification repair preimage differs; stop'; END IF;
END $entry$;

-- Serialize local review only. Recheck mutable scope after acquiring locks.
LOCK TABLE public.notifications,public.feed_posts,public.feed_post_comments,
 hoopcheck_deletion_private.worker_state,hoopcheck_push_private.group_config,
 hoopcheck_private_group.notification_config IN SHARE MODE;
DO $fence$ BEGIN
 IF EXISTS (SELECT FROM public.notifications)
 OR EXISTS (SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>now())
 OR NOT EXISTS (SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS (SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND enabled IS FALSE)
 THEN RAISE EXCEPTION 'Isolated notification repair scope changed'; END IF;
END $fence$;

CREATE OR REPLACE FUNCTION hoop_dm_private.actor()
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
                                                        BEGIN
                                                         IF public.confirm_active_account_session() IS NOT TRUE OR hoopcheck_security.mfa_satisfied() IS NOT TRUE
                                                            OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE enabled)
                                                               OR NOT hoop_dm_private.member_ok(auth.uid()) THEN
                                                                 RAISE EXCEPTION 'Direct messages unavailable' USING ERRCODE='42501'; END IF;
                                                                  RETURN auth.uid();
                                                                  END $function$;

CREATE OR REPLACE FUNCTION hoop_dm_private.member_ok(p_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
                                                  SELECT EXISTS(SELECT FROM public.profiles p JOIN auth.users u ON u.id=p.id
                                                    WHERE p.id=p_id AND p.moderation_status <> 'suspended' AND p.is_adult IS TRUE
                                                      AND u.role='authenticated' AND u.is_anonymous IS FALSE AND (u.banned_until IS NULL OR u.banned_until <= now())
                                                        AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=p.id))
                                                        $function$;

CREATE OR REPLACE FUNCTION hoop_dm_private.blocked(a uuid, b uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
                                                                   SELECT EXISTS(SELECT FROM public.user_blocks
                                                                     WHERE (blocker_id=a AND blocked_id=b) OR (blocker_id=b AND blocked_id=a))
                                                                     $function$;

CREATE OR REPLACE FUNCTION hoop_dm_private.peer(p_conversation uuid, a uuid, allow_blocked boolean DEFAULT false)
 RETURNS uuid
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
DECLARE b uuid;
BEGIN
SELECT CASE WHEN c.participant_a_id=a THEN c.participant_b_id ELSE c.participant_a_id END INTO b
FROM hoop_dm_private.conversations c WHERE c.id=p_conversation AND a IN(c.participant_a_id,c.participant_b_id)
AND (c.started_by=a OR c.last_message_at IS NOT NULL OR c.request_accepted_at IS NOT NULL
OR NOT EXISTS(SELECT FROM hoop_dm_private.config WHERE requests_enabled));
IF b IS NULL OR (NOT allow_blocked AND (NOT hoop_dm_private.member_ok(b) OR hoop_dm_private.blocked(a,b)))
THEN RAISE EXCEPTION 'Conversation unavailable' USING ERRCODE='42501'; END IF;
RETURN b;
END $function$;

CREATE OR REPLACE FUNCTION hoop_dm_private.pair_lock(a uuid, b uuid)
 RETURNS void
 LANGUAGE sql
 SET search_path TO ''
AS $function$
                                                                      SELECT pg_advisory_xact_lock(hashtextextended(least(a,b)::text||':'||greatest(a,b)::text,92161))
                                                                      $function$;

CREATE OR REPLACE FUNCTION private.post16_account_interaction_allowed(p_other_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null and p_other_id is not null
    and (p_other_id = auth.uid() or not exists (
      select 1 from public.user_blocks b
      where (b.blocker_id=auth.uid() and b.blocked_id=p_other_id)
         or (b.blocker_id=p_other_id and b.blocked_id=auth.uid())
    ));
$function$;

CREATE OR REPLACE FUNCTION hoopcheck_push_private.eligible(p_notice uuid, p_device uuid, p_revision uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 SELECT (EXISTS(SELECT FROM hoopcheck_push_private.config WHERE singleton AND enabled) AND EXISTS(
 SELECT FROM hoopcheck_push_private.devices d JOIN hoopcheck_push_private.preferences pref ON pref.owner_id=d.owner_id AND pref.chat_enabled
 JOIN public.notifications n ON n.user_id=d.owner_id
 JOIN public.player_contact_messages m ON m.id=n.id AND m.request_id=n.target_id
 JOIN public.player_contact_requests r ON r.id=m.request_id AND r.status='accepted'
 WHERE d.id=p_device AND d.revision=p_revision AND n.id=p_notice AND n.target_type='conversation' AND n.notification_type='chat_message' AND n.read_at IS NULL
 AND n.created_at>now()-interval '10 minutes' AND n.user_id IN (r.requester_id,r.player_id) AND m.sender_id IN (r.requester_id,r.player_id) AND m.sender_id<>n.user_id
 AND hoopcheck_push_private.session_valid(d.owner_id,d.session_id)
 AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id IN (d.owner_id,m.sender_id))
 AND NOT EXISTS(SELECT FROM public.user_blocks b WHERE (b.blocker_id=m.sender_id AND b.blocked_id=n.user_id) OR (b.blocker_id=n.user_id AND b.blocked_id=m.sender_id) )
 -- Exact #1740 legacy-chat mute predicate, while preserving installed private group branch.
 AND NOT EXISTS(SELECT FROM hoop_dm_private.participant_state ps JOIN hoop_dm_private.conversations c ON c.id=ps.conversation_id AND c.participant_a_id=least(r.requester_id,r.player_id) AND c.participant_b_id=greatest(r.requester_id,r.player_id) WHERE ps.member_id=n.user_id AND ps.muted))) OR (
 EXISTS(SELECT FROM hoopcheck_push_private.config WHERE singleton AND enabled)
 AND EXISTS(SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled)
 AND EXISTS(
   SELECT FROM hoopcheck_push_private.devices d
   JOIN hoopcheck_push_private.preferences p ON p.owner_id=d.owner_id AND p.chat_enabled
   JOIN public.notifications n ON n.user_id=d.owner_id
   WHERE d.id=p_device AND d.revision=p_revision AND n.id=p_notice AND n.target_id=n.id
    AND n.target_type='private_group_event' AND n.notification_type='private_group_message'
    AND n.read_at IS NULL AND n.created_at>now()-interval '10 minutes'
    AND hoopcheck_push_private.session_valid(d.owner_id,d.session_id)
    AND NOT EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=d.owner_id)
    AND hoopcheck_private_group.notification_visible(d.owner_id,n.id,true)
 ));
$function$;

CREATE OR REPLACE FUNCTION private.hoopfeed_can_read_author(p_author_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select auth.uid() is not null
    and not exists (
      select 1 from public.user_blocks block
      where (block.blocker_id = auth.uid() and block.blocked_id = p_author_id)
         or (block.blocker_id = p_author_id and block.blocked_id = auth.uid())
    )
    and (
      p_author_id = auth.uid()
      or public.is_current_user_admin_or_moderator()
      or exists (
        select 1 from public.follow_relationships follow
        join public.profiles author on author.id = follow.target_id
        where follow.follower_id = auth.uid()
          and follow.target_id = p_author_id
          and follow.target_type in ('player', 'fan')
          and follow.target_type = author.account_type
      )
    );
$function$;



CREATE OR REPLACE FUNCTION private.hoopfeed_can_read_post_author(p_author_id uuid, p_community_visible boolean)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select private.hoopfeed_can_read_author(p_author_id)
    or (
      p_community_visible
      and auth.uid() is not null
      and exists (
        select 1 from public.profiles author
        where author.id = p_author_id and author.profile_visibility = 'public'
      )
      and not exists (
        select 1 from public.user_blocks block
        where (block.blocker_id = auth.uid() and block.blocked_id = p_author_id)
           or (block.blocker_id = p_author_id and block.blocked_id = auth.uid())
      )
    );
$function$;
REVOKE ALL ON FUNCTION private.hoopfeed_can_read_post_author(uuid,boolean) FROM PUBLIC,anon,authenticated,service_role;
GRANT EXECUTE ON FUNCTION private.hoopfeed_can_read_post_author(uuid,boolean) TO authenticated;

create or replace function private.hoopfeed_can_read_reshare_source(p_source_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  with recursive sources as (
    select id, shared_post_id, author_id, status, expires_at, community_visible
    from public.feed_posts where id = p_source_id
    union
    select post.id, post.shared_post_id, post.author_id, post.status, post.expires_at, post.community_visible
    from public.feed_posts post join sources on sources.shared_post_id = post.id
  )
  select coalesce(bool_or(shared_post_id is null), false)
    and coalesce(bool_and(
      status = 'approved'
      and (expires_at is null or expires_at > now())
      and private.hoopfeed_can_read_post_author(author_id, community_visible)
    ), false)
  from sources;
$$;

-- Reconcile only original legacy Feed policy variants, preserving Story guards
-- and deletion freeze. Never introduce a generic/staff notification bypass.
DROP POLICY "player experience feed read" ON public.feed_posts;
DROP POLICY "player feed comments read" ON public.feed_post_comments;
alter policy "unified hoopfeed approved posts read" on public.feed_posts to authenticated
using (
  (
    status = 'approved'
    and (expires_at is null or expires_at > now())
    and (select public.can_use_unified_hoopfeed())
    and private.hoopfeed_can_read_post_author(author_id, community_visible)
    and (shared_post_id is null or private.hoopfeed_can_read_reshare_source(shared_post_id))
  )
  or (
    status <> 'approved'
    and (author_id = (select auth.uid()) or (select public.is_current_user_admin_or_moderator()))
  )
);
create policy post16_feed_comment_block_guard on public.feed_post_comments
as restrictive for select to authenticated
using (private.post16_account_interaction_allowed(author_id));

-- The old 7/4 notification allowlists currently reject even the already-installed
-- legacy chat producer. Restore only its exact reviewed type/pair. Do not add
-- absent group/trust/follower producers or alter the isolated conversation-only RLS.
DO $chat_constraint$ BEGIN
 IF NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.notifications'::regclass
 AND conname='notifications_notification_type_check' AND contype='c' AND convalidated
 AND pg_get_constraintdef(oid)='CHECK ((notification_type = ANY (ARRAY[''review''::text, ''rating''::text, ''update''::text, ''game_reminder''::text, ''group_request''::text, ''group_approved''::text, ''group_report''::text])))')
 OR NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.notifications'::regclass
 AND conname='notifications_target_type_check' AND contype='c' AND convalidated
 AND pg_get_constraintdef(oid)='CHECK ((target_type = ANY (ARRAY[''team''::text, ''coach''::text, ''league''::text, ''game''::text])))')
 OR NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='public.player_contact_messages'::regclass
 AND tgname='hoopchat_message_notification' AND tgenabled='O' AND NOT tgisinternal
 AND tgfoid=to_regprocedure('hoopcheck_chat_private.notify_confirmed_chat_message()')
 AND md5(pg_get_triggerdef(oid))='2bceefd23a81c75f930e3de6cc6c91a4')
 OR NOT EXISTS (SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_chat_private.notify_confirmed_chat_message()')
 AND md5(pg_get_functiondef(oid))='666da2555ab131b9686dcbe73aeb8d12'
 AND proowner='postgres'::regrole AND prosecdef AND proconfig=ARRAY['search_path=""']
 AND proacl::text='{postgres=X/postgres}')
 OR NOT EXISTS (SELECT FROM pg_constraint WHERE conrelid='public.notifications'::regclass
 AND conname='hoopchat_notification_pair_check' AND contype='c' AND convalidated
 AND pg_get_constraintdef(oid)='CHECK (((target_type = ''conversation''::text) = (notification_type = ''chat_message''::text)))')
 OR NOT EXISTS (SELECT FROM pg_class WHERE oid='public.notifications'::regclass AND relrowsecurity
 AND NOT has_table_privilege('anon',oid,'INSERT') AND NOT has_table_privilege('authenticated',oid,'INSERT'))
 OR NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications'
 AND policyname='hoopchat_notification_visibility' AND permissive='RESTRICTIVE' AND cmd='ALL'
 AND md5(coalesce(qual,'')||coalesce(with_check,''))='20806592b9f909b544d2990c2aa09695')
 THEN RAISE EXCEPTION 'Exact installed chat producer/check prerequisites absent'; END IF;
END $chat_constraint$;
ALTER TABLE public.notifications DROP CONSTRAINT notifications_notification_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_notification_type_check
 CHECK ((notification_type IN ('review','rating','update','game_reminder','group_request','group_approved','group_report')) OR notification_type='chat_message');
ALTER TABLE public.notifications DROP CONSTRAINT notifications_target_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_target_type_check
 CHECK ((target_type IN ('team','coach','league','game')) OR target_type='conversation');

DO $exit$
BEGIN
 IF EXISTS (SELECT FROM (VALUES
 ('hoop_dm_private.actor()','87f93b2213e75504f5ddbe3924f56586','64f2610eba4cd7eb6911f5c98462670b',false,'s','{postgres=X/postgres}'),
 ('hoop_dm_private.member_ok(uuid)','ee511a0b29c4a1f678aa56677bff4b78','c72ba616f5e756aeecbc1edeba5d21be',false,'s','{postgres=X/postgres}'),
 ('hoop_dm_private.blocked(uuid,uuid)','2050d01d2cabebef904e0aa850b5c2dd','a7d0e972049f0c08c71948b010864c24',false,'s','{postgres=X/postgres}'),
 ('hoop_dm_private.peer(uuid,uuid,boolean)','5687b78b297d93f10196c25e33db36c5','1fddce01da04e1b21bc37d3dde9e67e5',false,'s','{postgres=X/postgres}'),
 ('hoop_dm_private.pair_lock(uuid,uuid)','bf68707b0e8e961e48bc8f186a3e65b9','4f2723d7b1d6125ab53ea494568349f7',false,'v','{postgres=X/postgres}'),
 ('private.post16_account_interaction_allowed(uuid)','f6ea37f5ba2f8ab667c2223119d64e6a','8b41976bbdf963b7c503bc5801da470b',true,'s','{postgres=X/postgres,authenticated=X/postgres}'),
 ('hoopcheck_push_private.eligible(uuid,uuid,uuid)','26a0e696158c4cff9e387a911e21f226','fb50c86156ed2e12e7c6cec9adbe0801',false,'s','{postgres=X/postgres}'),
 ('private.hoopfeed_can_read_author(uuid)','92f7b69a06a0342dc8d023e84f37e399',NULL,true,'s','{postgres=X/postgres,authenticated=X/postgres}'),
 ('private.hoopfeed_can_read_post_author(uuid,boolean)','7d34263290816772c2bb32a89aedd139',NULL,true,'s','{postgres=X/postgres,authenticated=X/postgres}'),
 ('private.hoopfeed_can_read_reshare_source(uuid)','5876c74a3e8e844e5201b81bca1eb738','2ffb133fc6d8b2f52b6fdd96a915ada1',true,'s','{postgres=X/postgres,authenticated=X/postgres}')
 ) v(fn,body_hash,definition_hash,definer,volatility,acl)
 WHERE NOT EXISTS (SELECT FROM pg_proc p WHERE p.oid=to_regprocedure(v.fn)
 AND md5(p.prosrc)=v.body_hash AND (v.definition_hash IS NULL OR md5(pg_get_functiondef(p.oid))=v.definition_hash)
 AND p.proowner='postgres'::regrole AND p.prosecdef=v.definer AND p.provolatile::text=v.volatility
 AND p.proconfig=ARRAY['search_path=""'] AND p.proacl::text=v.acl))
 OR NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='public' AND tablename='feed_post_comments'
 AND policyname='post16_feed_comment_block_guard' AND permissive='RESTRICTIVE' AND cmd='SELECT')
 OR NOT EXISTS (SELECT FROM pg_policies WHERE schemaname='public' AND tablename='notifications'
 AND policyname='isolated_conversation_only' AND permissive='RESTRICTIVE' AND cmd='ALL'
 AND roles=ARRAY['authenticated'::name] AND md5(coalesce(qual,'')||coalesce(with_check,''))='fc86d64050e8ec5c2064d84aaea03d1e')
 OR NOT EXISTS (SELECT FROM hoopcheck_push_private.group_config WHERE singleton AND enabled IS FALSE)
 OR NOT EXISTS (SELECT FROM hoopcheck_private_group.notification_config WHERE singleton AND enabled IS FALSE)
 THEN RAISE EXCEPTION 'Notification repair readback mismatch'; END IF;
END $exit$;

ROLLBACK;
