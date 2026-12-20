DO $test$
DECLARE club uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; men uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'; women uuid:='cccccccc-cccc-4ccc-8ccc-cccccccccccc'; staff uuid:='33333333-3333-4333-8333-333333333333'; m uuid; w uuid; receipt jsonb; mr uuid; wr uuid;
BEGIN
 PERFORM set_config('fixture.session','yes',true); PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.actor','11111111-1111-4111-8111-111111111111',true);
 receipt:=public.team_hq_scoped_staff_execute('{"action":"list_clubs"}');
 IF receipt<>jsonb_build_array(jsonb_build_object('clubId',club,'directory','men')) THEN RAISE EXCEPTION 'Men list scope failed'; END IF;
 BEGIN PERFORM private.team_hq_scoped_invite('women',club,'staff@example.com'); RAISE EXCEPTION 'Cross-directory invitation allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 m:=(private.team_hq_scoped_execute(jsonb_build_object('action','invite','clubId',club,'directory','men','email','staff@example.com'))->>'invitationId')::uuid;
 BEGIN PERFORM private.team_hq_scoped_invite('men',club,'staff@example.com'); RAISE EXCEPTION 'Duplicate invitation allowed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM set_config('fixture.actor','22222222-2222-4222-8222-222222222222',true);
 w:=private.team_hq_scoped_invite('women',club,'staff@example.com');
 BEGIN PERFORM private.team_hq_scoped_accept(m); RAISE EXCEPTION 'Wrong email allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',staff::text,true);
 receipt:=private.team_hq_scoped_execute(jsonb_build_object('action','accept','invitationId',m));
 IF receipt<>jsonb_build_object('clubId',club,'directory','men') THEN RAISE EXCEPTION 'Wrong men receipt'; END IF;
 IF private.team_hq_scoped_accept(w)<>women THEN RAISE EXCEPTION 'Wrong women receipt'; END IF;
 BEGIN PERFORM private.team_hq_scoped_accept(w); RAISE EXCEPTION 'Replay allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF private.team_hq_scoped_lock_grant('men',club) IS DISTINCT FROM men OR private.team_hq_scoped_lock_grant('women',club) IS DISTINCT FROM women THEN RAISE EXCEPTION 'Staff grant scope failed'; END IF;
 BEGIN PERFORM private.team_hq_scoped_lock_grant('unknown',club); RAISE EXCEPTION 'Invalid scope accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF jsonb_array_length(public.team_hq_scoped_staff_execute('{"action":"roster_clubs"}'))<>2 THEN RAISE EXCEPTION 'Staff club discovery failed'; END IF;
 BEGIN PERFORM public.team_hq_scoped_reply('men',club,'dddddddd-dddd-4ddd-8ddd-dddddddddddd','reply'); RAISE EXCEPTION 'Unpaid reply accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.subscriber','yes',true);
 BEGIN PERFORM public.team_hq_scoped_reply('men',club,'dddddddd-dddd-4ddd-8ddd-dddddddddddd','reply'); RAISE EXCEPTION 'Blocked reply accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.unblocked','yes',true);
 mr:=(public.team_hq_scoped_staff_execute(jsonb_build_object('action','roster_create','directory','men','clubId',club,'title','Guard opening','season','2027','description',''))->>'id')::uuid;
 wr:=(private.team_hq_scoped_roster_create('women',club,'Forward opening','2027',NULL)->>'id')::uuid;
 IF jsonb_array_length(private.team_hq_scoped_roster_list('men',club))<>1 OR (private.team_hq_scoped_roster_list('men',club)->0->>'id')::uuid IS DISTINCT FROM mr THEN RAISE EXCEPTION 'Men roster scope leaked'; END IF;
 IF (public.team_hq_scoped_staff_execute(jsonb_build_object('action','roster_list','directory','women','clubId',club))->0->>'id')::uuid IS DISTINCT FROM wr THEN RAISE EXCEPTION 'Women roster scope leaked'; END IF;
 BEGIN PERFORM public.team_hq_scoped_staff_execute(jsonb_build_object('action','roster_close','directory','women','clubId',club,'openingId',mr)); RAISE EXCEPTION 'Cross-directory close allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF private.team_hq_scoped_roster_close('men',club,mr)->>'status'<>'closed' THEN RAISE EXCEPTION 'Close not confirmed'; END IF;
 receipt:=public.team_hq_scoped_reply('men',club,'dddddddd-dddd-4ddd-8ddd-dddddddddddd','Thank you for your review.');
 IF receipt->>'state' IS DISTINCT FROM 'pending' OR receipt->>'directory' IS DISTINCT FROM 'men' THEN RAISE EXCEPTION 'Invalid men reply receipt'; END IF;
 IF public.team_hq_scoped_reply('men',club,'dddddddd-dddd-4ddd-8ddd-dddddddddddd',' Thank you for your review. ') IS DISTINCT FROM receipt THEN RAISE EXCEPTION 'Exact men retry did not recover the same receipt'; END IF;
 receipt:=public.team_hq_scoped_reply('women',club,'dddddddd-dddd-4ddd-8ddd-dddddddddddd','Thank you for your feedback.');
 IF receipt->>'state' IS DISTINCT FROM 'pending' OR receipt->>'directory' IS DISTINCT FROM 'women' THEN RAISE EXCEPTION 'Invalid women reply receipt'; END IF;
 IF public.team_hq_scoped_reply('women',club,'dddddddd-dddd-4ddd-8ddd-dddddddddddd',' Thank you for your feedback. ') IS DISTINCT FROM receipt THEN RAISE EXCEPTION 'Exact women retry did not recover the same receipt'; END IF;
 IF (SELECT count(*) FROM private.team_hq_scoped_review_replies WHERE state='pending')<>2 THEN RAISE EXCEPTION 'Same-ID reply scope collision'; END IF;
 BEGIN PERFORM private.team_hq_scoped_reply_submit('men',club,'dddddddd-dddd-4ddd-8ddd-dddddddddddd','Duplicate'); RAISE EXCEPTION 'Duplicate reply allowed'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN PERFORM private.team_hq_scoped_reply_submit('men',club,'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','Pending review'); RAISE EXCEPTION 'Unapproved review reply allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM private.team_hq_scoped_reply_submit('women',club,'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee','Wrong table'); RAISE EXCEPTION 'Wrong table reply allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM private.team_hq_scoped_reply_submit('men',club,'ffffffff-ffff-4fff-8fff-ffffffffffff','Other club'); RAISE EXCEPTION 'Other club reply allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM private.team_hq_scoped_moderate_post('women',club,'10000000-0000-4000-8000-000000000001','remove'); RAISE EXCEPTION 'Colliding women group mapped to men'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.team_hq_moderate_group_post(club,'10000000-0000-4000-8000-000000000003','remove'); RAISE EXCEPTION 'Other group moderation allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.team_hq_moderate_group_post(club,'10000000-0000-4000-8000-000000000002','pin');
 IF EXISTS(SELECT FROM public.team_fan_group_posts WHERE id='10000000-0000-4000-8000-000000000001' AND is_pinned) OR NOT EXISTS(SELECT FROM public.team_fan_group_posts WHERE id='10000000-0000-4000-8000-000000000002' AND is_pinned) THEN RAISE EXCEPTION 'Atomic pin replacement failed'; END IF;
 PERFORM public.team_hq_moderate_group_post(club,'10000000-0000-4000-8000-000000000002','remove');
 IF NOT EXISTS(SELECT FROM public.team_fan_group_posts WHERE id='10000000-0000-4000-8000-000000000002' AND status='removed' AND NOT is_pinned) THEN RAISE EXCEPTION 'Removal failed'; END IF;
 PERFORM set_config('fixture.actor','22222222-2222-4222-8222-222222222222',true);
 PERFORM private.team_hq_scoped_moderate_post('women','99999999-9999-4999-8999-999999999999','10000000-0000-4000-8000-000000000003','pin');
 INSERT INTO public.team_fan_group_moderators VALUES(club,auth.uid(),'fan_co_moderator');
 PERFORM public.team_hq_moderate_group_post(club,'10000000-0000-4000-8000-000000000001','pin');
 DELETE FROM public.team_fan_group_moderators WHERE user_id=auth.uid();
 BEGIN PERFORM public.team_hq_moderate_group_post(club,'10000000-0000-4000-8000-000000000001','remove'); RAISE EXCEPTION 'Revoked appointment accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT count(*) FROM private.team_hq_scoped_moderation_log)<>4 THEN RAISE EXCEPTION 'Moderation audit missing'; END IF;
 PERFORM set_config('fixture.actor',staff::text,true);
 BEGIN PERFORM private.team_hq_scoped_roster_create('men',club,'x',NULL,NULL); RAISE EXCEPTION 'Invalid title accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM set_config('fixture.actor','11111111-1111-4111-8111-111111111111',true);
 IF private.team_hq_scoped_lock_grant('men',club) IS DISTINCT FROM men THEN RAISE EXCEPTION 'Owner grant failed'; END IF;
 BEGIN PERFORM public.team_hq_scoped_reply('men',club,'dddddddd-dddd-4ddd-8ddd-dddddddddddd','Thank you for your review.'); RAISE EXCEPTION 'Owner replayed a staff receipt'; EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN PERFORM private.team_hq_scoped_lock_grant('women',club); RAISE EXCEPTION 'Other directory owner grant allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF private.team_hq_scoped_revoke('men',club,staff) IS NOT TRUE THEN RAISE EXCEPTION 'Revoke failed'; END IF;
 IF NOT EXISTS(SELECT FROM private.team_hq_scoped_grants WHERE claim_id=men AND user_id=staff AND revoked_at IS NOT NULL) OR NOT EXISTS(SELECT FROM private.team_hq_scoped_grants WHERE claim_id=women AND user_id=staff AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Cross-directory revocation'; END IF;
 PERFORM set_config('fixture.actor',staff::text,true);
 BEGIN PERFORM private.team_hq_scoped_lock_grant('men',club); RAISE EXCEPTION 'Revoked grant accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF private.team_hq_scoped_lock_grant('women',club) IS DISTINCT FROM women THEN RAISE EXCEPTION 'Other directory grant lost'; END IF;
 INSERT INTO public.account_deletion_requests VALUES(staff,'pending');
 BEGIN PERFORM private.team_hq_scoped_lock_grant('women',club); RAISE EXCEPTION 'Deleting staff grant accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 DELETE FROM public.account_deletion_requests WHERE user_id=staff;
 PERFORM set_config('fixture.session','no',true);
 BEGIN PERFORM private.team_hq_scoped_lock_grant('women',club); RAISE EXCEPTION 'Inactive session grant accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.session','yes',true);
 UPDATE public.profile_claim_requests SET status='rejected' WHERE id=women;
 IF EXISTS(SELECT FROM private.team_hq_scoped_grants WHERE claim_id=women AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Claim withdrawal failed'; END IF;
 BEGIN PERFORM private.team_hq_scoped_lock_grant('women',club); RAISE EXCEPTION 'Rejected claim grant accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF NOT EXISTS(SELECT FROM private.team_hq_scoped_roster_openings WHERE id=wr AND claim_id=women AND status='closed') THEN RAISE EXCEPTION 'Claim withdrawal did not close opening'; END IF;
 IF NOT EXISTS(SELECT FROM private.team_hq_scoped_review_replies WHERE claim_id=women AND state='withdrawn') OR NOT EXISTS(SELECT FROM private.team_hq_scoped_review_replies WHERE claim_id=men AND state='pending') THEN RAISE EXCEPTION 'Cross-directory reply withdrawal failed'; END IF;
 UPDATE public.profile_claim_requests SET status='approved' WHERE id=women;
 BEGIN PERFORM private.team_hq_scoped_lock_grant('women',club); RAISE EXCEPTION 'Reapproved claim resurrected staff'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- Sprint additions: directory can_manage, roster expiry + public read, reply moderation/publication.
 IF public.team_hq_can_manage('men',club) IS NOT FALSE OR public.team_hq_can_manage('women',club) IS NOT FALSE THEN RAISE EXCEPTION 'Revoked staff grant passed can_manage'; END IF;
 PERFORM set_config('fixture.actor','11111111-1111-4111-8111-111111111111',true);
 IF public.team_hq_can_manage('men',club) IS NOT TRUE OR public.team_hq_can_manage('women',club) IS NOT FALSE THEN RAISE EXCEPTION 'Owner can_manage scope failed'; END IF;
 mr:=(private.team_hq_scoped_roster_create('men',club,'Center opening','2027',NULL)->>'id')::uuid;
 IF (public.team_hq_scoped_staff_execute(jsonb_build_object('action','roster_set_expiry','directory','men','clubId',club,'openingId',mr,'expiresAt','2000-01-01T23:59:59.999Z'))->>'expiresAt')::timestamptz IS DISTINCT FROM '2000-01-01T23:59:59.999Z'::timestamptz THEN RAISE EXCEPTION 'Expiry receipt mismatch'; END IF;
 BEGIN PERFORM public.team_hq_scoped_staff_execute(jsonb_build_object('action','roster_set_expiry','directory','men','clubId',club,'openingId',mr,'expiresAt','infinity')); RAISE EXCEPTION 'Invalid expiry accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF EXISTS(SELECT FROM jsonb_array_elements(private.team_hq_scoped_roster_list_public('men',club)) e WHERE (e->>'id')::uuid=mr) THEN RAISE EXCEPTION 'Expired opening publicly listed'; END IF;
 PERFORM private.team_hq_scoped_roster_set_expiry('men',club,mr,clock_timestamp()+interval '7 days');
 IF NOT EXISTS(SELECT FROM jsonb_array_elements(private.team_hq_scoped_roster_list_public('men',club)) e WHERE (e->>'id')::uuid=mr) THEN RAISE EXCEPTION 'Unexpired opening missing from public list'; END IF;
 IF jsonb_array_length(private.team_hq_scoped_roster_list_public('women',club))<>0 THEN RAISE EXCEPTION 'Women public roster leaked a closed opening'; END IF;
 IF public.team_hq_review_reply('men',club,'dddddddd-dddd-4ddd-8ddd-dddddddddddd') IS NOT NULL THEN RAISE EXCEPTION 'Pending reply publicly visible'; END IF;
 SELECT id INTO wr FROM private.team_hq_scoped_review_replies WHERE claim_id=men AND state='pending';
 PERFORM set_config('fixture.actor',staff::text,true);
 BEGIN PERFORM private.team_hq_scoped_reply_moderate('men',club,wr,'published'); RAISE EXCEPTION 'Non-moderator published a reply'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO public.admin_roles VALUES(staff,'admin');
 BEGIN PERFORM private.team_hq_scoped_reply_moderate('women',club,wr,'published'); RAISE EXCEPTION 'Cross-directory reply moderation allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 receipt:=private.team_hq_scoped_reply_moderate('men',club,wr,'published');
 IF receipt->>'state' IS DISTINCT FROM 'published' THEN RAISE EXCEPTION 'Reply publication failed'; END IF;
 IF (public.team_hq_review_reply('men',club,'dddddddd-dddd-4ddd-8ddd-dddddddddddd')->>'body') IS DISTINCT FROM 'Thank you for your review.' THEN RAISE EXCEPTION 'Published reply read failed'; END IF;
 BEGIN PERFORM private.team_hq_scoped_reply_moderate('men',club,wr,'rejected'); RAISE EXCEPTION 'Reply re-moderation allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 DELETE FROM public.admin_roles WHERE user_id=staff;
 PERFORM set_config('fixture.mfa','no',true);
 BEGIN PERFORM private.team_hq_scoped_execute('{"action":"list_clubs"}'); RAISE EXCEPTION 'MFA bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(role) WHERE has_function_privilege(r.role,'private.team_hq_scoped_execute(jsonb)','EXECUTE') OR has_function_privilege(r.role,'private.team_hq_scoped_lock_grant(text,uuid)','EXECUTE') OR has_function_privilege(r.role,'private.team_hq_scoped_roster_create(text,uuid,text,text,text)','EXECUTE') OR has_table_privilege(r.role,'private.team_hq_scoped_roster_openings','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(r.role,'public.team_hq_scoped_reply(text,uuid,uuid,text)','EXECUTE') OR has_function_privilege(r.role,'private.team_hq_scoped_reply_authorized(text,uuid,uuid,text)','EXECUTE') OR has_function_privilege(r.role,'private.team_hq_scoped_reply_submit(text,uuid,uuid,text)','EXECUTE') OR has_table_privilege(r.role,'private.team_hq_scoped_review_replies','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(r.role,'private.team_hq_scoped_moderate_post(text,uuid,uuid,text)','EXECUTE') OR has_function_privilege(r.role,'public.team_hq_moderate_group_post(uuid,uuid,text)','EXECUTE') OR has_function_privilege(r.role,'private.team_hq_group_post_authorized(uuid,uuid,text)','EXECUTE') OR has_table_privilege(r.role,'private.team_hq_scoped_moderation_log','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(r.role,'public.team_hq_scoped_staff_execute(jsonb)','EXECUTE') OR has_function_privilege(r.role,'private.team_hq_scoped_staff_authorized(jsonb)','EXECUTE') OR has_table_privilege(r.role,'private.team_hq_scoped_grants','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(r.role,'private.team_hq_scoped_roster_set_expiry(text,uuid,uuid,timestamptz)','EXECUTE') OR has_function_privilege(r.role,'private.team_hq_scoped_roster_list_public(text,uuid)','EXECUTE') OR has_function_privilege(r.role,'public.team_hq_roster_openings(text,uuid)','EXECUTE') OR has_function_privilege(r.role,'private.team_hq_scoped_reply_moderate(text,uuid,uuid,text)','EXECUTE') OR has_function_privilege(r.role,'private.team_hq_scoped_reply_published(text,uuid,uuid)','EXECUTE') OR has_function_privilege(r.role,'public.team_hq_review_reply(text,uuid,uuid)','EXECUTE') OR has_function_privilege(r.role,'private.team_hq_scoped_can_manage(text,uuid)','EXECUTE') OR has_function_privilege(r.role,'public.team_hq_can_manage(text,uuid)','EXECUTE')) THEN RAISE EXCEPTION 'ACL leak'; END IF;
 INSERT INTO private.team_hq_scoped_invitations(claim_id,invitee_email) VALUES(men,'staff@example.com'),(men,'unrelated@example.com');
 DELETE FROM auth.users WHERE id=staff;
 IF EXISTS(SELECT FROM private.team_hq_scoped_invitations WHERE invitee_email='staff@example.com')
 OR NOT EXISTS(SELECT FROM private.team_hq_scoped_invitations WHERE invitee_email='unrelated@example.com')
 OR EXISTS(SELECT FROM private.team_hq_scoped_grants WHERE user_id=staff)
 OR EXISTS(SELECT FROM private.team_hq_scoped_roster_openings WHERE created_by=staff)
 OR EXISTS(SELECT FROM private.team_hq_scoped_review_replies WHERE responder_id=staff)
 OR EXISTS(SELECT FROM private.team_hq_scoped_moderation_log WHERE actor_id=staff)
 THEN RAISE EXCEPTION 'Scoped staff deletion or unrelated invitation retention failed'; END IF;
 DELETE FROM auth.users WHERE id='11111111-1111-4111-8111-111111111111';
 IF EXISTS(SELECT FROM private.team_hq_scoped_invitations WHERE claim_id=men)
 OR NOT EXISTS(SELECT FROM public.profile_claim_requests WHERE id=women)
 OR NOT EXISTS(SELECT FROM public.reviews WHERE id='dddddddd-dddd-4ddd-8ddd-dddddddddddd')
 THEN RAISE EXCEPTION 'Owner deletion crossed the directory or review boundary'; END IF;
 RAISE NOTICE 'Scoped staff synthetic fixture PASS';
END $test$;
ROLLBACK;
DO $$ BEGIN IF to_regclass('private.team_hq_scoped_grants') IS NOT NULL OR to_regprocedure('private.team_hq_scoped_execute(jsonb)') IS NOT NULL OR to_regprocedure('private.team_hq_scoped_lock_grant(text,uuid)') IS NOT NULL OR to_regclass('private.team_hq_scoped_roster_openings') IS NOT NULL OR to_regclass('private.team_hq_scoped_review_replies') IS NOT NULL OR to_regprocedure('private.team_hq_scoped_reply_submit(text,uuid,uuid,text)') IS NOT NULL OR to_regclass('private.team_hq_scoped_moderation_log') IS NOT NULL OR to_regprocedure('private.team_hq_scoped_moderate_post(text,uuid,uuid,text)') IS NOT NULL OR to_regprocedure('public.team_hq_scoped_staff_execute(jsonb)') IS NOT NULL OR to_regprocedure('private.team_hq_scoped_staff_authorized(jsonb)') IS NOT NULL OR to_regprocedure('private.team_hq_scoped_roster_set_expiry(text,uuid,uuid,timestamptz)') IS NOT NULL OR to_regprocedure('private.team_hq_scoped_roster_list_public(text,uuid)') IS NOT NULL OR to_regprocedure('public.team_hq_roster_openings(text,uuid)') IS NOT NULL OR to_regprocedure('private.team_hq_scoped_reply_moderate(text,uuid,uuid,text)') IS NOT NULL OR to_regprocedure('private.team_hq_scoped_reply_published(text,uuid,uuid)') IS NOT NULL OR to_regprocedure('public.team_hq_review_reply(text,uuid,uuid)') IS NOT NULL OR to_regprocedure('private.team_hq_scoped_can_manage(text,uuid)') IS NOT NULL OR to_regprocedure('public.team_hq_can_manage(text,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Rollback leaked objects'; END IF; END $$;
