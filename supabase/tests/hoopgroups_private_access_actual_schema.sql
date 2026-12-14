-- Review-only private-access test body for a verified empty PG17.12 restore.
-- The companion launcher wraps candidate and fixture in a rollback-only transaction.
-- Do not execute on a hosted database. Reuse the reviewed Auth fixture without stubs.
INSERT INTO auth.users(id,email,encrypted_password,email_confirmed_at,aud,role,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
VALUES
 ('a1111111-1111-4111-8111-111111111111','group-accept-a@example.invalid','fixture',now(),'authenticated','authenticated',now(),now(),'{"provider":"email"}','{"account_type":"player","gender":"male","birthdate":"1990-01-01","username":"group_accept_a","position":"PG","years_pro":"5","professional_experience":"true","agreed_to_terms":"true","terms_accepted_at":"2026-11-28T00:00:00Z","terms_version":"1","full_name":"Group Acceptance A"}'),
 ('b2222222-2222-4222-8222-222222222222','group-accept-b@example.invalid','fixture',now(),'authenticated','authenticated',now(),now(),'{"provider":"email"}','{"account_type":"player","gender":"male","birthdate":"1990-01-01","username":"group_accept_b","position":"PG","years_pro":"5","professional_experience":"true","agreed_to_terms":"true","terms_accepted_at":"2026-11-28T00:00:00Z","terms_version":"1","full_name":"Group Acceptance B"}');
INSERT INTO auth.sessions(id,user_id,created_at,updated_at,aal)
VALUES ('a3333333-3333-4333-8333-333333333333','a1111111-1111-4111-8111-111111111111',now(),now(),'aal1'),
 ('b4444444-4444-4444-8444-444444444444','b2222222-2222-4222-8222-222222222222',now(),now(),'aal1');

INSERT INTO public.player_contact_requests(requester_id,player_id,status,responded_at)
 VALUES('a1111111-1111-4111-8111-111111111111','b2222222-2222-4222-8222-222222222222','accepted',now());
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1","session_id":"a3333333-3333-4333-8333-333333333333","is_anonymous":false}',true);
SELECT set_config('request.jwt.claim.sub','a1111111-1111-4111-8111-111111111111',true);
DO $$ DECLARE gid uuid; BEGIN
 IF public.confirm_active_account_session() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Actual session guard failed'; END IF;
 BEGIN PERFORM public.hoop_group_access_snapshot(); RAISE EXCEPTION 'Default-off bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- Use the real column-limited grant, RLS, and V2 default-channel trigger.
 INSERT INTO public.hoop_group_spaces(slug,name,category,description,owner_id)
 VALUES('qa-private-accept-public','QA public group','global','Synthetic',auth.uid()) RETURNING id INTO gid;
 IF (SELECT count(*) FROM public.hoop_group_channels WHERE space_id=gid)<>3 OR NOT EXISTS(SELECT FROM public.hoop_group_members WHERE space_id=gid AND user_id=auth.uid()) THEN RAISE EXCEPTION 'Actual public creation/defaults failed'; END IF;
 BEGIN UPDATE public.hoop_group_spaces SET owner_id='b2222222-2222-4222-8222-222222222222' WHERE id=gid; RAISE EXCEPTION 'Owner reassignment allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: real public creation, defaults, owner column protection and default-off access';
END $$;
RESET ROLE;
UPDATE hoopcheck_group_access.config SET enabled=true WHERE singleton;
SET LOCAL ROLE authenticated;
DO $$ BEGIN
 PERFORM public.hoop_group_access_action('create_private_group',p_target=>'c1111111-1111-4111-8111-111111111111',p_name=>'QA private group');
 PERFORM public.hoop_group_access_action('create_private_group',p_target=>'c1111111-1111-4111-8111-111111111111',p_name=>'QA private group');
 IF (SELECT count(*) FROM public.hoop_group_channels WHERE space_id='c1111111-1111-4111-8111-111111111111')<>3 THEN RAISE EXCEPTION 'Private default channels missing or duplicated'; END IF;
 PERFORM public.hoop_group_access_action('create_private_channel','c1111111-1111-4111-8111-111111111111','c2222222-2222-4222-8222-222222222222',p_name=>'QA private topic');
 PERFORM public.hoop_group_access_action('invite','c1111111-1111-4111-8111-111111111111','b2222222-2222-4222-8222-222222222222');
 INSERT INTO public.hoop_group_posts(id,channel_id,author_id,body) VALUES('d1111111-1111-4111-8111-111111111111','c2222222-2222-4222-8222-222222222222',auth.uid(),'Synthetic pending post');
 RAISE NOTICE 'PASS: private creation, idempotent retry, invitation and pending post';
END $$;
SELECT set_config('request.jwt.claims','{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal1","session_id":"b4444444-4444-4444-8444-444444444444","is_anonymous":false}',true);
SELECT set_config('request.jwt.claim.sub','b2222222-2222-4222-8222-222222222222',true);
DO $$ DECLARE inv uuid; BEGIN
 IF public.confirm_active_account_session() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Recipient session failed'; END IF;
 IF EXISTS(SELECT FROM public.hoop_group_spaces WHERE id='c1111111-1111-4111-8111-111111111111') OR EXISTS(SELECT FROM public.hoop_group_channels WHERE id='c2222222-2222-4222-8222-222222222222') THEN RAISE EXCEPTION 'Private metadata leaked before invite'; END IF;
 BEGIN INSERT INTO public.hoop_group_members(space_id,user_id) VALUES('c1111111-1111-4111-8111-111111111111',auth.uid()); RAISE EXCEPTION 'Direct private join allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 inv:=(public.hoop_group_access_snapshot()->'invitations'->0->>'id')::uuid;
 IF inv IS NULL THEN RAISE EXCEPTION 'Targeted invitation missing'; END IF;
 PERFORM public.hoop_group_access_action('accept_invite',p_target=>inv);
 IF NOT EXISTS(SELECT FROM public.hoop_group_spaces WHERE id='c1111111-1111-4111-8111-111111111111') OR EXISTS(SELECT FROM public.hoop_group_channels WHERE id='c2222222-2222-4222-8222-222222222222') OR EXISTS(SELECT FROM public.hoop_group_posts WHERE id='d1111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'Member/channel access boundary failed'; END IF;
 BEGIN INSERT INTO public.hoop_group_posts(channel_id,author_id,body) VALUES('c2222222-2222-4222-8222-222222222222',auth.uid(),'Denied'); RAISE EXCEPTION 'Private write allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: invite-only access, private channel and post denial';
END $$;
SELECT set_config('request.jwt.claims','{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1","session_id":"a3333333-3333-4333-8333-333333333333","is_anonymous":false}',true);
SELECT set_config('request.jwt.claim.sub','a1111111-1111-4111-8111-111111111111',true);
SELECT public.hoop_group_access_action('grant_channel','c1111111-1111-4111-8111-111111111111','b2222222-2222-4222-8222-222222222222','c2222222-2222-4222-8222-222222222222');
SELECT public.hoop_group_access_action('promote_moderator','c1111111-1111-4111-8111-111111111111','b2222222-2222-4222-8222-222222222222');
SELECT set_config('request.jwt.claims','{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal1","session_id":"b4444444-4444-4444-8444-444444444444","is_anonymous":false}',true);
SELECT set_config('request.jwt.claim.sub','b2222222-2222-4222-8222-222222222222',true);
DO $$ BEGIN
 IF jsonb_array_length(public.hoop_group_access_snapshot('c1111111-1111-4111-8111-111111111111')->'queue')<>1 THEN RAISE EXCEPTION 'Scoped queue failed'; END IF;
 PERFORM public.hoop_group_access_action('moderate','c1111111-1111-4111-8111-111111111111','d1111111-1111-4111-8111-111111111111',p_status=>'approved');
 IF NOT EXISTS(SELECT FROM public.hoop_group_posts WHERE id='d1111111-1111-4111-8111-111111111111' AND moderation_status='approved') THEN RAISE EXCEPTION 'Moderated post missing'; END IF;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1","session_id":"a3333333-3333-4333-8333-333333333333","is_anonymous":false}',true);
SELECT set_config('request.jwt.claim.sub','a1111111-1111-4111-8111-111111111111',true);
SELECT public.hoop_group_access_action('revoke_channel','c1111111-1111-4111-8111-111111111111','b2222222-2222-4222-8222-222222222222','c2222222-2222-4222-8222-222222222222');
SELECT set_config('request.jwt.claims','{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal1","session_id":"b4444444-4444-4444-8444-444444444444","is_anonymous":false}',true);
SELECT set_config('request.jwt.claim.sub','b2222222-2222-4222-8222-222222222222',true);
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.hoop_group_channels WHERE id='c2222222-2222-4222-8222-222222222222') OR EXISTS(SELECT FROM public.hoop_group_posts WHERE id='d1111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'Revoked channel leaked'; END IF;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1","session_id":"a3333333-3333-4333-8333-333333333333","is_anonymous":false}',true);
SELECT set_config('request.jwt.claim.sub','a1111111-1111-4111-8111-111111111111',true);
SELECT public.hoop_group_access_action('ban_member','c1111111-1111-4111-8111-111111111111','b2222222-2222-4222-8222-222222222222');
RESET ROLE;
UPDATE hoopcheck_group_access.config SET enabled=false WHERE singleton;
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal1","session_id":"b4444444-4444-4444-8444-444444444444","is_anonymous":false}',true);
SELECT set_config('request.jwt.claim.sub','b2222222-2222-4222-8222-222222222222',true);
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.hoop_group_spaces WHERE id='c1111111-1111-4111-8111-111111111111') OR EXISTS(SELECT FROM public.hoop_group_posts WHERE id='d1111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'Disable widened privacy'; END IF;
 BEGIN PERFORM public.hoop_group_access_snapshot(); RAISE EXCEPTION 'Disabled access accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM * FROM hoopcheck_group_access.invitations; RAISE EXCEPTION 'Private grant leaked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.hoop_group_moderation_events WHERE post_id='d1111111-1111-4111-8111-111111111111' AND actor_id='b2222222-2222-4222-8222-222222222222' AND to_status='approved')<>1 OR EXISTS(SELECT FROM hoopcheck_group_access.moderators WHERE space_id='c1111111-1111-4111-8111-111111111111') OR EXISTS(SELECT FROM hoopcheck_group_access.channel_grants WHERE space_id='c1111111-1111-4111-8111-111111111111') THEN RAISE EXCEPTION 'Moderation audit or cascade failed'; END IF;
 RAISE NOTICE 'PASS: moderation, revocation, ban, cascade, disabled privacy and private table denial';
END $$;
