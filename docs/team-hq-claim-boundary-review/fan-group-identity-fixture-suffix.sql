DO $history$
DECLARE mirror uuid:='99999999-9999-4999-8999-999999999999'; fan uuid:='44444444-4444-4444-8444-444444444444'; fan2 uuid:='55555555-5555-4555-8555-555555555555'; post uuid:='10000000-0000-4000-8000-000000000003'; g uuid; r jsonb;
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=mirror;
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 PERFORM set_config('fixture.actor',fan::text,true);
 BEGIN PERFORM public.fan_group_scoped_history_posts('women',mirror,g,10); RAISE EXCEPTION 'Nonmember read history'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM private.fan_group_scoped_membership('women',mirror,'join');
 r:=public.fan_group_scoped_history_posts('women',mirror,g,10);
 IF jsonb_array_length(r->'posts')<>1 OR (r->'posts'->0->>'id')::uuid IS DISTINCT FROM post OR r->'posts'->0 ? 'image_url' OR r->'posts'->0 ? 'imageUrl' THEN RAISE EXCEPTION 'Scoped post receipt mismatch'; END IF;
 r:=public.fan_group_scoped_history_comments('women',mirror,g,post,10);
 IF jsonb_array_length(r->'comments')<>1 OR (r->'comments'->0->>'id')::uuid IS DISTINCT FROM '20000000-0000-4000-8000-000000000002'::uuid THEN RAISE EXCEPTION 'Scoped comments mismatch'; END IF;
 IF jsonb_array_length(public.fan_group_scoped_history_posts('women',mirror,g,10,'2026-12-01T12:00:00Z',post)->'posts')<>0 THEN RAISE EXCEPTION 'Cursor duplicated post'; END IF;
 BEGIN PERFORM public.fan_group_scoped_history_comments('women',mirror,g,'10000000-0000-4000-8000-000000000001',10); RAISE EXCEPTION 'Foreign post read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.fan_group_scoped_history_posts('women',mirror,'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',10); RAISE EXCEPTION 'Foreign group read'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.fan_group_scoped_history_posts('women',mirror,g,51); RAISE EXCEPTION 'Unbounded page'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM set_config('fixture.unblocked','no',true);
 IF jsonb_array_length(public.fan_group_scoped_history_posts('women',mirror,g,10)->'posts')<>0 THEN RAISE EXCEPTION 'Blocked author visible'; END IF;
 BEGIN PERFORM public.fan_group_scoped_history_comments('women',mirror,g,post,10); RAISE EXCEPTION 'Blocked parent readable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.unblocked','yes',true);
 UPDATE public.team_fan_group_posts SET status='removed' WHERE id=post;
 IF jsonb_array_length(public.fan_group_scoped_history_posts('women',mirror,g,10)->'posts')<>0 THEN RAISE EXCEPTION 'Removed post visible'; END IF;
 BEGIN PERFORM public.fan_group_scoped_history_comments('women',mirror,g,post,10); RAISE EXCEPTION 'Removed parent readable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE public.team_fan_group_posts SET status='published' WHERE id=post;
 INSERT INTO public.account_deletion_requests VALUES(fan2,'pending');
 IF jsonb_array_length(public.fan_group_scoped_history_posts('women',mirror,g,10)->'posts')<>0 THEN RAISE EXCEPTION 'Deletion-blocked author visible'; END IF;
 DELETE FROM public.account_deletion_requests WHERE user_id=fan2 AND status='pending';
 PERFORM private.fan_group_scoped_membership('women',mirror,'leave');
 BEGIN PERFORM public.fan_group_scoped_history_posts('women',mirror,g,10); RAISE EXCEPTION 'Former member read history'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(name) WHERE has_function_privilege(r.name,'private.fan_group_scoped_history_group(text,uuid,uuid)','EXECUTE') OR has_function_privilege(r.name,'public.fan_group_scoped_history_posts(text,uuid,uuid,integer,timestamptz,uuid)','EXECUTE') OR has_function_privilege(r.name,'public.fan_group_scoped_history_comments(text,uuid,uuid,uuid,integer,timestamptz,uuid)','EXECUTE') OR has_function_privilege(r.name,'private.fan_group_scoped_history_posts(text,uuid,uuid,integer,timestamptz,uuid)','EXECUTE') OR has_function_privilege(r.name,'private.fan_group_scoped_history_comments(text,uuid,uuid,uuid,integer,timestamptz,uuid)','EXECUTE')) THEN RAISE EXCEPTION 'History reader ACL leak'; END IF;
 RAISE NOTICE 'Scoped text history membership, parent visibility, block, deletion, cursor and ACL checks passed';
END $history$;
DO $submit$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; fan uuid:='44444444-4444-4444-8444-444444444444'; parent uuid:='10000000-0000-4000-8000-000000000003'; req uuid:='88888888-8888-4888-8888-888888888888'; g uuid; receipt jsonb; before_posts bigint; before_comments bigint;
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 SELECT count(*) INTO before_posts FROM public.team_fan_group_posts;
 SELECT count(*) INTO before_comments FROM public.team_fan_group_comments;
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 BEGIN PERFORM public.fan_group_scoped_submit_text('women',club,g,'post',NULL,req,'Fixture post'); RAISE EXCEPTION 'Nonmember submission'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 receipt:=public.fan_group_scoped_submit_text('women',club,g,'post',NULL,req,'Fixture post');
 IF receipt->>'status'<>'pending' OR (receipt->>'userId')::uuid<>fan OR (receipt->>'groupId')::uuid<>g THEN RAISE EXCEPTION 'Invalid receipt'; END IF;
 IF public.fan_group_scoped_submit_text('women',club,g,'post',NULL,req,'Fixture post') IS DISTINCT FROM receipt THEN RAISE EXCEPTION 'Retry not idempotent'; END IF;
 BEGIN PERFORM public.fan_group_scoped_submit_text('women',club,g,'post',NULL,req,'Changed post'); RAISE EXCEPTION 'Idempotency collision'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.fan_group_scoped_submit_text('men',club,g,'post',NULL,gen_random_uuid(),'Foreign directory'); RAISE EXCEPTION 'Cross-directory write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.fan_group_scoped_submit_text('women',club,g,'comment','10000000-0000-4000-8000-000000000001',gen_random_uuid(),'Foreign parent'); RAISE EXCEPTION 'Cross-group parent write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.unblocked','no',true);
 BEGIN PERFORM public.fan_group_scoped_submit_text('women',club,g,'comment',parent,gen_random_uuid(),'Blocked author'); RAISE EXCEPTION 'Blocked parent write'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.unblocked','yes',true);
 PERFORM public.fan_group_scoped_submit_text('women',club,g,'comment',parent,gen_random_uuid(),'Fixture comment');
 -- The queue must reject even an incorrectly scoped privileged insert.
 BEGIN
  INSERT INTO private.fan_group_scoped_submissions(group_id,author_id,request_id,kind,parent_post_id,body)
  VALUES(g,fan,gen_random_uuid(),'comment','10000000-0000-4000-8000-000000000001','Wrong parent');
  RAISE EXCEPTION 'Cross-group queue FK missing';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 -- Exercise parent-map erasure inside a subtransaction; preserve the
 -- historical fixture and the queued record for downstream quota checks.
 BEGIN
  DELETE FROM private.fan_group_scoped_post_map WHERE legacy_id=parent AND group_id=g;
  IF EXISTS(SELECT FROM private.fan_group_scoped_submissions WHERE parent_post_id=parent AND group_id=g)
  THEN RAISE EXCEPTION 'Pending comments survived parent-map erasure'; END IF;
  RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Restore fixture after erasure check';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN NULL; END;
 IF NOT EXISTS(SELECT FROM private.fan_group_scoped_submissions WHERE parent_post_id=parent AND group_id=g)
 THEN RAISE EXCEPTION 'Erasure fixture did not roll back'; END IF;
 PERFORM set_config('fixture.session','no',true);
 BEGIN PERFORM public.fan_group_scoped_submit_text('women',club,g,'post',NULL,req,'Fixture post'); RAISE EXCEPTION 'Revoked session replay'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.session','yes',true);
 INSERT INTO public.account_deletion_requests VALUES(fan,'pending');
 BEGIN PERFORM public.fan_group_scoped_submit_text('women',club,g,'post',NULL,req,'Fixture post'); RAISE EXCEPTION 'Deletion-pending replay'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 DELETE FROM public.account_deletion_requests WHERE user_id=fan AND status='pending';

 PERFORM set_config('fixture.mfa','no',true);
 BEGIN PERFORM public.fan_group_scoped_submit_text('women',club,g,'post',NULL,gen_random_uuid(),'MFA bypass'); RAISE EXCEPTION 'MFA bypass accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.mfa','yes',true);
 FOR i IN 1..10 LOOP PERFORM public.fan_group_scoped_submit_text('women',club,g,'post',NULL,gen_random_uuid(),'Fixture quota'); END LOOP;
 BEGIN PERFORM public.fan_group_scoped_submit_text('women',club,g,'post',NULL,gen_random_uuid(),'Over quota'); RAISE EXCEPTION 'Quota bypass'; EXCEPTION WHEN SQLSTATE '54000' THEN NULL; END;
 PERFORM private.fan_group_scoped_membership('women',club,'leave');
 IF (SELECT count(*) FROM private.fan_group_scoped_submissions WHERE group_id=g AND author_id=fan AND status='pending')<>12
 OR (SELECT count(*) FROM public.team_fan_group_posts)<>before_posts OR (SELECT count(*) FROM public.team_fan_group_comments)<>before_comments
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(name) WHERE has_table_privilege(r.name,'private.fan_group_scoped_submissions','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(r.name,'public.fan_group_scoped_submit_text(text,uuid,uuid,text,uuid,uuid,text)','EXECUTE') OR has_function_privilege(r.name,'private.fan_group_scoped_submit_text(text,uuid,uuid,text,uuid,uuid,text)','EXECUTE')) THEN RAISE EXCEPTION 'Submission isolation or ACL failed'; END IF;
 RAISE NOTICE 'Scoped text pending submissions, exact parent scope, idempotency, quota, membership, MFA and ACL checks passed';
END $submit$;
DO $review$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; fan uuid:='44444444-4444-4444-8444-444444444444'; owner_id uuid:='22222222-2222-4222-8222-222222222222'; other_owner uuid:='11111111-1111-4111-8111-111111111111'; g uuid; post_id uuid; comment_id uuid; r jsonb; before_posts bigint; before_comments bigint;
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 SELECT id INTO STRICT post_id FROM private.fan_group_scoped_submissions WHERE group_id=g AND body='Fixture post';
 SELECT id INTO STRICT comment_id FROM private.fan_group_scoped_submissions WHERE group_id=g AND body='Fixture comment';
 SELECT count(*) INTO before_posts FROM public.team_fan_group_posts;
 SELECT count(*) INTO before_comments FROM public.team_fan_group_comments;
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 BEGIN PERFORM public.fan_group_scoped_review_queue('women',club,g,20); RAISE EXCEPTION 'Ordinary fan read review queue'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',other_owner::text,true);
 BEGIN PERFORM public.fan_group_scoped_review_decide('women',club,g,post_id,'approved_for_publication'); RAISE EXCEPTION 'Other club owner approved'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 r:=public.fan_group_scoped_review_queue_for_club('women',club,20);
 IF r IS DISTINCT FROM public.fan_group_scoped_review_queue('women',club,g,20) THEN RAISE EXCEPTION 'Club queue mismatch'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) a(name) WHERE has_function_privilege(a.name,'private.fan_group_scoped_review_queue_for_club(text,uuid,integer)','EXECUTE') OR has_function_privilege(a.name,'public.fan_group_scoped_review_queue_for_club(text,uuid,integer)','EXECUTE')) THEN RAISE EXCEPTION 'Club queue ACL leak'; END IF;
 IF jsonb_array_length(r->'submissions')<>12 OR (r->>'userId')::uuid<>owner_id THEN RAISE EXCEPTION 'Review queue scope mismatch'; END IF;
 r:=public.fan_group_scoped_review_decide('women',club,g,post_id,'approved_for_publication');
 IF r->>'decision'<>'approved_for_publication' OR (r->>'published')::boolean IS NOT FALSE THEN RAISE EXCEPTION 'Approval published unexpectedly'; END IF;
 IF public.fan_group_scoped_review_decide('women',club,g,post_id,'approved_for_publication') IS DISTINCT FROM r THEN RAISE EXCEPTION 'Review retry mismatch'; END IF;
 BEGIN PERFORM public.fan_group_scoped_review_decide('women',club,g,post_id,'rejected'); RAISE EXCEPTION 'Conflicting review accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.fan_group_scoped_review_decide('women',club,g,comment_id,'rejected');
 IF jsonb_array_length(public.fan_group_scoped_review_queue('women',club,g,20)->'submissions')<>10 THEN RAISE EXCEPTION 'Decided submissions still pending'; END IF;
 PERFORM set_config('fixture.mfa','no',true);
 BEGIN PERFORM public.fan_group_scoped_review_queue('women',club,g,20); RAISE EXCEPTION 'Review MFA bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.mfa','yes',true);
 UPDATE public.profile_claim_requests SET status='rejected' WHERE entity_id=club AND requester_id=owner_id;
 BEGIN PERFORM public.fan_group_scoped_review_queue('women',club,g,20); RAISE EXCEPTION 'Revoked claim reviewed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE public.profile_claim_requests SET status='approved' WHERE entity_id=club AND requester_id=owner_id;
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'leave');
 IF (SELECT count(*) FROM private.fan_group_scoped_submission_decisions)<>2
 OR (SELECT count(*) FROM public.team_fan_group_posts)<>before_posts OR (SELECT count(*) FROM public.team_fan_group_comments)<>before_comments
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) a(name) WHERE has_table_privilege(a.name,'private.fan_group_scoped_submission_decisions','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(a.name,'private.fan_group_scoped_review_actor(text,uuid,uuid)','EXECUTE') OR has_function_privilege(a.name,'public.fan_group_scoped_review_queue(text,uuid,uuid,integer)','EXECUTE') OR has_function_privilege(a.name,'private.fan_group_scoped_review_queue(text,uuid,uuid,integer)','EXECUTE') OR has_function_privilege(a.name,'public.fan_group_scoped_review_decide(text,uuid,uuid,uuid,text)','EXECUTE') OR has_function_privilege(a.name,'private.fan_group_scoped_review_decide(text,uuid,uuid,uuid,text)','EXECUTE')) THEN RAISE EXCEPTION 'Review isolation or ACL failed'; END IF;
 RAISE NOTICE 'Scoped moderator decisions, exact owner, revoked claim, MFA, immutable retry, no publication and ACL checks passed';
END $review$;
DO $co_review$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; owner_id uuid:='22222222-2222-4222-8222-222222222222'; fan uuid:='44444444-4444-4444-8444-444444444444'; co uuid:='55555555-5555-4555-8555-555555555555'; g uuid; target uuid; own_id uuid; r jsonb; original_joined_at timestamptz;
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 SELECT joined_at INTO STRICT original_joined_at FROM private.fan_group_scoped_members WHERE group_id=g AND user_id=co;
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 SELECT q.id INTO STRICT target FROM private.fan_group_scoped_submissions q
 WHERE q.group_id=g AND q.author_id=fan AND NOT EXISTS(SELECT FROM private.fan_group_scoped_submission_decisions d WHERE d.submission_id=q.id)
 ORDER BY q.created_at,q.id LIMIT 1;
 PERFORM set_config('fixture.actor',co::text,true);
 BEGIN PERFORM public.fan_group_scoped_review_queue_for_club('women',club,20); RAISE EXCEPTION 'Legacy moderator gained review'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 own_id:=(public.fan_group_scoped_submit_text('women',club,g,'post',NULL,gen_random_uuid(),'Co moderator own fixture')->>'submissionId')::uuid;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'appoint_co_moderator',co);
 PERFORM set_config('fixture.actor',co::text,true);
 r:=public.fan_group_scoped_review_queue_for_club('women',club,20);
 IF jsonb_array_length(r->'submissions')<>10 OR EXISTS(SELECT FROM jsonb_array_elements(r->'submissions') v WHERE (v->>'id')::uuid=own_id) THEN RAISE EXCEPTION 'Co moderator queue or self exclusion mismatch'; END IF;
 BEGIN PERFORM public.fan_group_scoped_review_decide('women',club,g,own_id,'approved_for_publication'); RAISE EXCEPTION 'Co moderator self approved'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.fan_group_scoped_review_queue_for_club('men',club,20); RAISE EXCEPTION 'Co moderator crossed directory'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 r:=public.fan_group_scoped_review_decide('women',club,g,target,'approved_for_publication');
 IF r->>'decision'<>'approved_for_publication' OR (r->>'published')::boolean IS NOT FALSE THEN RAISE EXCEPTION 'Co moderator publication bypass'; END IF;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 UPDATE public.profile_claim_requests SET status='rejected' WHERE entity_id=club AND requester_id=owner_id;
 UPDATE public.profile_claim_requests SET status='approved' WHERE entity_id=club AND requester_id=owner_id;
 PERFORM set_config('fixture.actor',co::text,true);
 BEGIN PERFORM public.fan_group_scoped_review_queue_for_club('women',club,20); RAISE EXCEPTION 'Revoked appointment resurrected'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'appoint_co_moderator',co);
 INSERT INTO public.account_deletion_requests VALUES(owner_id,'pending');
 PERFORM set_config('fixture.actor',co::text,true);
 BEGIN PERFORM public.fan_group_scoped_review_queue_for_club('women',club,20); RAISE EXCEPTION 'Deletion-pending issuer authorized review'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 DELETE FROM public.account_deletion_requests WHERE user_id=owner_id AND status='pending';
 PERFORM private.fan_group_scoped_membership('women',club,'leave');
 BEGIN PERFORM public.fan_group_scoped_review_queue_for_club('women',club,20); RAISE EXCEPTION 'Former member reviewed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- Restore the exact mapped fixture membership, including original join time,
 -- for downstream legacy mapping checks; this is not a production operation.
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 UPDATE private.fan_group_scoped_members SET joined_at=original_joined_at WHERE group_id=g AND user_id=co;
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'leave');
 RAISE NOTICE 'Fresh co-moderator review, self-review denial, exact scope, issuer revocation/deletion and membership checks passed';
END $co_review$;
DO $publication$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; fan uuid:='44444444-4444-4444-8444-444444444444'; co uuid:='55555555-5555-4555-8555-555555555555'; owner_id uuid:='22222222-2222-4222-8222-222222222222'; g uuid; approved_id uuid; rejected_id uuid; revoked_id uuid; pending_id uuid; comment_id uuid; parent uuid:='10000000-0000-4000-8000-000000000003'; r jsonb; bp bigint; bc bigint;
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 SELECT count(*) INTO bp FROM public.team_fan_group_posts;
 SELECT count(*) INTO bc FROM public.team_fan_group_comments;
 SELECT id INTO STRICT approved_id FROM private.fan_group_scoped_submissions WHERE group_id=g AND body='Fixture post';
 SELECT id INTO STRICT rejected_id FROM private.fan_group_scoped_submissions WHERE group_id=g AND body='Fixture comment';
 SELECT q.id INTO STRICT revoked_id FROM private.fan_group_scoped_submissions q JOIN private.fan_group_scoped_submission_decisions d ON d.submission_id=q.id WHERE q.group_id=g AND d.reviewer_id=co;
 SELECT q.id INTO pending_id FROM private.fan_group_scoped_submissions q WHERE q.group_id=g AND q.author_id=fan AND NOT EXISTS(SELECT FROM private.fan_group_scoped_submission_decisions d WHERE d.submission_id=q.id) LIMIT 1;
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 BEGIN PERFORM private.fan_group_scoped_publish_text('women',club,g,approved_id); RAISE EXCEPTION 'Fan published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 BEGIN PERFORM private.fan_group_scoped_publish_text('women',club,g,rejected_id); RAISE EXCEPTION 'Rejected content published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM private.fan_group_scoped_publish_text('women',club,g,pending_id); RAISE EXCEPTION 'Unreviewed content published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM private.fan_group_scoped_publish_text('women',club,g,revoked_id); RAISE EXCEPTION 'Revoked co-review published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM private.fan_group_scoped_publish_text('men',club,g,approved_id); RAISE EXCEPTION 'Foreign directory published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 INSERT INTO public.account_deletion_requests VALUES(fan,'pending');
 BEGIN PERFORM private.fan_group_scoped_publish_text('women',club,g,approved_id); RAISE EXCEPTION 'Deletion-pending author published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 DELETE FROM public.account_deletion_requests WHERE user_id=fan AND status='pending';
 r:=private.fan_group_scoped_publish_text('women',club,g,approved_id);
 IF r->>'status'<>'publication_recorded' OR (r->>'submissionId')::uuid IS DISTINCT FROM approved_id OR private.fan_group_scoped_publish_text('women',club,g,approved_id) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Publication receipt or retry mismatch'; END IF;
 -- Comment publication rechecks the author/parent pair, not publisher/parent.
 -- Existing quota is full, so temporarily age the fixture queue inside this
 -- rollback-only transaction.
 UPDATE private.fan_group_scoped_submissions SET created_at=clock_timestamp()-interval '2 hours' WHERE group_id=g AND author_id=fan;
 PERFORM set_config('fixture.actor',fan::text,true);
 comment_id:=(public.fan_group_scoped_submit_text('women',club,g,'comment',parent,gen_random_uuid(),'Publication comment fixture')->>'submissionId')::uuid;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 PERFORM public.fan_group_scoped_review_decide('women',club,g,comment_id,'approved_for_publication');
 INSERT INTO public.user_blocks(blocker_id,blocked_id) VALUES(co,fan);
 BEGIN PERFORM private.fan_group_scoped_publish_text('women',club,g,comment_id); RAISE EXCEPTION 'Blocked author pair published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 DELETE FROM public.user_blocks WHERE blocker_id=co AND blocked_id=fan;
 UPDATE public.team_fan_group_posts SET status='removed' WHERE id=parent;
 BEGIN PERFORM private.fan_group_scoped_publish_text('women',club,g,comment_id); RAISE EXCEPTION 'Removed parent published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE public.team_fan_group_posts SET status='published' WHERE id=parent;
 PERFORM private.fan_group_scoped_publish_text('women',club,g,comment_id);
 -- Fresh co-review requires explicit current issuer publication.
 PERFORM private.fan_group_scoped_membership('women',club,'appoint_co_moderator',co);
 PERFORM set_config('fixture.actor',co::text,true);
 PERFORM public.fan_group_scoped_review_decide('women',club,g,pending_id,'approved_for_publication');
 BEGIN PERFORM private.fan_group_scoped_publish_text('women',club,g,pending_id); RAISE EXCEPTION 'Co-moderator published directly'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 PERFORM private.fan_group_scoped_publish_text('women',club,g,pending_id);
 PERFORM private.fan_group_scoped_membership('women',club,'remove_co_moderator',co);
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'leave');
 IF (SELECT count(*) FROM private.fan_group_scoped_publications)<>3
 OR (SELECT count(*) FROM public.team_fan_group_posts)<>bp OR (SELECT count(*) FROM public.team_fan_group_comments)<>bc
 OR EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_table_privilege(x.name,'private.fan_group_scoped_publications','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(x.name,'private.fan_group_scoped_publish_text(text,uuid,uuid,uuid)','EXECUTE'))
 THEN RAISE EXCEPTION 'Publication isolation or ACL failed'; END IF;
 RAISE NOTICE 'Scoped publication marker, owner/issuer authorization, rejected/pending/revoked denial, author pair, parent, idempotency and ACL checks passed';
END $publication$;
SAVEPOINT published_history_fixture;
DO $published_history$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; fan uuid:='44444444-4444-4444-8444-444444444444'; co uuid:='55555555-5555-4555-8555-555555555555'; parent uuid:='10000000-0000-4000-8000-000000000003'; g uuid; approved_id uuid; comment_id uuid; r jsonb; first_row jsonb;
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 SELECT id INTO STRICT approved_id FROM private.fan_group_scoped_submissions WHERE group_id=g AND body='Fixture post';
 SELECT id INTO STRICT comment_id FROM private.fan_group_scoped_submissions WHERE group_id=g AND body='Publication comment fixture';
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 r:=public.fan_group_scoped_history_posts('women',club,g,20);
 IF jsonb_array_length(r->'posts')<>3 OR NOT EXISTS(SELECT FROM jsonb_array_elements(r->'posts') j WHERE (j->>'id')::uuid=approved_id)
 OR EXISTS(SELECT FROM jsonb_array_elements(r->'posts') j JOIN private.fan_group_scoped_submissions q ON q.id=(j->>'id')::uuid WHERE NOT EXISTS(SELECT FROM private.fan_group_scoped_publications p WHERE p.submission_id=q.id))
 THEN RAISE EXCEPTION 'Published post visibility mismatch'; END IF;
 first_row:=public.fan_group_scoped_history_posts('women',club,g,1)->'posts'->0;
 IF jsonb_array_length(public.fan_group_scoped_history_posts('women',club,g,20,(first_row->>'createdAt')::timestamptz,(first_row->>'id')::uuid)->'posts')<>2 THEN RAISE EXCEPTION 'Combined history cursor mismatch'; END IF;
 r:=public.fan_group_scoped_history_comments('women',club,g,parent,20);
 IF jsonb_array_length(r->'comments')<>2 OR NOT EXISTS(SELECT FROM jsonb_array_elements(r->'comments') j WHERE (j->>'id')::uuid=comment_id)
 THEN RAISE EXCEPTION 'Published comment visibility mismatch'; END IF;
 IF jsonb_array_length(public.fan_group_scoped_history_comments('women',club,g,approved_id,20)->'comments')<>0 THEN RAISE EXCEPTION 'New parent history mismatch'; END IF;
 -- Visibility must be checked even for an empty page of comments.
 BEGIN
  DELETE FROM private.fan_group_scoped_publications WHERE submission_id=approved_id;
  BEGIN
   PERFORM public.fan_group_scoped_history_comments('women',club,g,approved_id,20);
   RAISE EXCEPTION 'Approval without publication marker exposed parent';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Restore publication fixture';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN NULL; END;
 IF jsonb_array_length(public.fan_group_scoped_history_comments('women',club,g,approved_id,20)->'comments')<>0 THEN RAISE EXCEPTION 'Restored publication parent unavailable'; END IF;

 INSERT INTO public.user_blocks(blocker_id,blocked_id) VALUES(co,fan);
 IF EXISTS(SELECT FROM jsonb_array_elements(public.fan_group_scoped_history_comments('women',club,g,parent,20)->'comments') j WHERE (j->>'id')::uuid=comment_id) THEN RAISE EXCEPTION 'Blocked author pair comment visible'; END IF;
 DELETE FROM public.user_blocks WHERE blocker_id=co AND blocked_id=fan;
 PERFORM set_config('fixture.actor',co::text,true);
 INSERT INTO public.account_deletion_requests VALUES(fan,'pending');
 IF jsonb_array_length(public.fan_group_scoped_history_posts('women',club,g,20)->'posts')<>1 THEN RAISE EXCEPTION 'Deletion-pending new author visible'; END IF;
 DELETE FROM public.account_deletion_requests WHERE user_id=fan AND status='pending';
 PERFORM set_config('fixture.unblocked','no',true);
 IF jsonb_array_length(public.fan_group_scoped_history_posts('women',club,g,20)->'posts')<>1 THEN RAISE EXCEPTION 'Blocked new author visible'; END IF;
 PERFORM set_config('fixture.unblocked','yes',true);
 BEGIN PERFORM public.fan_group_scoped_history_posts('men',club,g,20); RAISE EXCEPTION 'Foreign directory read published history'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'leave');
 BEGIN PERFORM public.fan_group_scoped_history_posts('women',club,g,20); RAISE EXCEPTION 'Former member read published history'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_table_privilege(x.name,'private.fan_group_scoped_read_posts','SELECT') OR has_table_privilege(x.name,'private.fan_group_scoped_read_comments','SELECT')) THEN RAISE EXCEPTION 'Published history view ACL leak'; END IF;
 RAISE NOTICE 'Combined published history, exact parent, cursor, pending/rejected exclusion, blocks, deletion and membership passed';
END $published_history$;
ROLLBACK TO SAVEPOINT published_history_fixture;
RELEASE SAVEPOINT published_history_fixture;
SAVEPOINT scoped_new_parent_fixture;
DO $new_parent$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; fan uuid:='44444444-4444-4444-8444-444444444444'; co uuid:='55555555-5555-4555-8555-555555555555'; owner_id uuid:='22222222-2222-4222-8222-222222222222'; g uuid; parent uuid; unpublished uuid; child uuid; req uuid:=gen_random_uuid(); receipt jsonb;
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 SELECT id INTO STRICT parent FROM private.fan_group_scoped_submissions WHERE group_id=g AND body='Fixture post';
 SELECT q.id INTO STRICT unpublished FROM private.fan_group_scoped_submissions q WHERE q.group_id=g AND q.kind='post' AND NOT EXISTS(SELECT FROM private.fan_group_scoped_publications p WHERE p.submission_id=q.id) LIMIT 1;
 PERFORM set_config('fixture.actor',co::text,true);
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 BEGIN PERFORM public.fan_group_scoped_submit_text('women',club,g,'comment',unpublished,gen_random_uuid(),'Pending parent'); RAISE EXCEPTION 'Unpublished parent accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 receipt:=public.fan_group_scoped_submit_text('women',club,g,'comment',parent,req,'New scoped parent reply');
 child:=(receipt->>'submissionId')::uuid;
 IF NOT EXISTS(SELECT FROM private.fan_group_scoped_submissions WHERE id=child AND scoped_parent_id=parent AND legacy_parent_id IS NULL) OR public.fan_group_scoped_submit_text('women',club,g,'comment',parent,req,'New scoped parent reply') IS DISTINCT FROM receipt THEN RAISE EXCEPTION 'Scoped parent binding or retry mismatch'; END IF;
 BEGIN PERFORM public.fan_group_scoped_submit_text('women',club,g,'comment',child,gen_random_uuid(),'Nested comment'); RAISE EXCEPTION 'Comment parent accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 PERFORM public.fan_group_scoped_review_decide('women',club,g,child,'approved_for_publication');
 INSERT INTO public.user_blocks(blocker_id,blocked_id) VALUES(fan,co);
 BEGIN PERFORM private.fan_group_scoped_publish_text('women',club,g,child); RAISE EXCEPTION 'Blocked new parent published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 DELETE FROM public.user_blocks WHERE blocker_id=fan AND blocked_id=co;
 -- The earlier publication scenario left the parent author outside this
 -- group. Prove that publication while the recipient is absent emits no
 -- alert, then roll back just that attempt and test current membership.
 BEGIN
  PERFORM private.fan_group_scoped_publish_text('women',club,g,child);
  IF EXISTS(SELECT FROM private.fan_group_scoped_reply_intents WHERE submission_id=child) THEN RAISE EXCEPTION 'Former member received reply intent'; END IF;
  RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Restore absent recipient publication fixture';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN NULL; END;
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 PERFORM set_config('fixture.actor',owner_id::text,true);
 PERFORM private.fan_group_scoped_publish_text('women',club,g,child);
 IF (SELECT count(*) FROM private.fan_group_scoped_reply_intents WHERE submission_id=child AND group_id=g AND recipient_id=fan)<>1 THEN RAISE EXCEPTION 'Exact reply recipient intent missing'; END IF;
 PERFORM private.fan_group_scoped_publish_text('women',club,g,child);
 IF (SELECT count(*) FROM private.fan_group_scoped_reply_intents WHERE submission_id=child)<>1 THEN RAISE EXCEPTION 'Duplicate reply intent'; END IF;
 PERFORM set_config('fixture.actor',fan::text,true);
 IF NOT EXISTS(SELECT FROM jsonb_array_elements(public.fan_group_scoped_inbox('women',club,g,50)->'events') e WHERE (e->>'submissionId')::uuid=child AND e->>'kind'='reply' AND (e->>'read')::boolean IS FALSE) THEN RAISE EXCEPTION 'Reply inbox event missing'; END IF;
 PERFORM public.fan_group_scoped_mark_inbox_read('women',club,g,child,'reply');
 PERFORM public.fan_group_scoped_mark_inbox_read('women',club,g,child,'reply');
 IF (SELECT count(*) FROM private.fan_group_scoped_inbox_reads WHERE submission_id=child AND recipient_id=fan AND event_kind='reply')<>1 THEN RAISE EXCEPTION 'Inbox marker not idempotent'; END IF;
 INSERT INTO public.user_blocks(blocker_id,blocked_id) VALUES(fan,co);
 IF EXISTS(SELECT FROM jsonb_array_elements(public.fan_group_scoped_inbox('women',club,g,50)->'events') e WHERE (e->>'submissionId')::uuid=child AND e->>'kind'='reply') THEN RAISE EXCEPTION 'Blocked reply event visible'; END IF;
 DELETE FROM public.user_blocks WHERE blocker_id=fan AND blocked_id=co;
 PERFORM set_config('fixture.actor',co::text,true);
 BEGIN PERFORM public.fan_group_scoped_mark_inbox_read('women',club,g,child,'reply'); RAISE EXCEPTION 'Foreign recipient marked reply'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_table_privilege(x.name,'private.fan_group_scoped_inbox_reads','SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege(x.name,'private.fan_group_scoped_inbox_events','SELECT') OR has_function_privilege(x.name,'public.fan_group_scoped_inbox(text,uuid,uuid,integer)','EXECUTE') OR has_function_privilege(x.name,'public.fan_group_scoped_mark_inbox_read(text,uuid,uuid,uuid,text)','EXECUTE')) THEN RAISE EXCEPTION 'Inbox ACL leak'; END IF;

 IF EXISTS(SELECT FROM private.fan_group_scoped_reply_intents WHERE submission_id=parent) THEN RAISE EXCEPTION 'Post triggered reply intent'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) roles(name) WHERE has_table_privilege(roles.name,'private.fan_group_scoped_reply_intents','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(roles.name,'private.fan_group_scoped_record_reply_intent()','EXECUTE')) THEN RAISE EXCEPTION 'Reply intent ACL leak'; END IF;
 PERFORM set_config('fixture.actor',co::text,true);
 IF NOT EXISTS(SELECT FROM jsonb_array_elements(public.fan_group_scoped_history_comments('women',club,g,parent,20)->'comments') j WHERE (j->>'id')::uuid=child) THEN RAISE EXCEPTION 'New scoped reply not visible'; END IF;
 -- Force a synthetic same-ID legacy collision. Neither parent source may be
 -- exposed or substituted; a previously published child must not reattach.
 BEGIN
  INSERT INTO public.team_fan_group_posts(id,team_id,status,author_id,body)
  VALUES(parent,club,'published',co,'Colliding legacy parent');
  INSERT INTO private.fan_group_scoped_post_map(legacy_id,group_id) VALUES(parent,g);
  IF EXISTS(SELECT FROM private.fan_group_scoped_read_posts WHERE id=parent)
  OR EXISTS(SELECT FROM private.fan_group_scoped_read_comments WHERE id=child)
  THEN RAISE EXCEPTION 'Ambiguous parent or child visible'; END IF;
  BEGIN PERFORM public.fan_group_scoped_history_comments('women',club,g,parent,20); RAISE EXCEPTION 'Ambiguous parent history exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN PERFORM public.fan_group_scoped_submit_text('women',club,g,'comment',parent,gen_random_uuid(),'Ambiguous reply'); RAISE EXCEPTION 'Ambiguous parent submission accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  RAISE EXCEPTION USING ERRCODE='P0002',MESSAGE='Restore collision fixture';
 EXCEPTION WHEN SQLSTATE 'P0002' THEN NULL; END;
 IF NOT EXISTS(SELECT FROM private.fan_group_scoped_read_comments WHERE id=child) THEN RAISE EXCEPTION 'Exact child not restored after collision fixture'; END IF;
 DELETE FROM private.fan_group_scoped_publications WHERE submission_id=parent;
 IF EXISTS(SELECT FROM private.fan_group_scoped_submissions WHERE id=child) OR EXISTS(SELECT FROM private.fan_group_scoped_publications WHERE submission_id=child) THEN RAISE EXCEPTION 'Scoped child survived publication removal'; END IF;
 IF EXISTS(SELECT FROM private.fan_group_scoped_reply_intents WHERE submission_id=child) THEN RAISE EXCEPTION 'Reply intent survived publication cascade'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) a(name) WHERE has_function_privilege(a.name,'private.fan_group_scoped_comment_parent(uuid,uuid,uuid,boolean)','EXECUTE')) THEN RAISE EXCEPTION 'Parent helper ACL leak'; END IF;
 RAISE NOTICE 'New published parent reply, pending denial, retry, author block, visibility, cascade and ACL checks passed';
END $new_parent$;
ROLLBACK TO SAVEPOINT scoped_new_parent_fixture;
RELEASE SAVEPOINT scoped_new_parent_fixture;
SAVEPOINT post_report_fixture;
DO $post_reports$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; fan uuid:='44444444-4444-4444-8444-444444444444'; co uuid:='55555555-5555-4555-8555-555555555555'; parent uuid:='10000000-0000-4000-8000-000000000003'; g uuid; approved_id uuid; pending_id uuid; r jsonb;
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 SELECT id INTO STRICT approved_id FROM private.fan_group_scoped_submissions WHERE group_id=g AND body='Fixture post';
 SELECT q.id INTO pending_id FROM private.fan_group_scoped_submissions q WHERE q.group_id=g AND q.kind='post' AND NOT EXISTS(SELECT FROM private.fan_group_scoped_publications p WHERE p.submission_id=q.id) LIMIT 1;
 IF pending_id IS NULL THEN RAISE EXCEPTION 'Missing pending report fixture'; END IF;
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 PERFORM set_config('fixture.actor',fan::text,true);
 BEGIN PERFORM public.fan_group_scoped_report_post('women',club,g,parent,'spam'); RAISE EXCEPTION 'Nonmember reported'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 r:=public.fan_group_scoped_report_post('women',club,g,parent,'spam');
 IF r->>'status'<>'recorded' OR (r->>'postId')::uuid IS DISTINCT FROM parent OR public.fan_group_scoped_report_post('women',club,g,parent,'spam') IS DISTINCT FROM r THEN RAISE EXCEPTION 'Legacy report retry mismatch'; END IF;
 BEGIN PERFORM public.fan_group_scoped_report_post('women',club,g,parent,'other'); RAISE EXCEPTION 'Conflicting report accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.fan_group_scoped_report_post('women',club,g,approved_id,'spam'); RAISE EXCEPTION 'Self report accepted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',co::text,true);
 BEGIN PERFORM public.fan_group_scoped_report_post('women',club,g,pending_id,'spam'); RAISE EXCEPTION 'Hidden content reported'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.fan_group_scoped_report_post('men',club,g,approved_id,'spam'); RAISE EXCEPTION 'Foreign directory reported'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.unblocked','no',true);
 BEGIN PERFORM public.fan_group_scoped_report_post('women',club,g,approved_id,'spam'); RAISE EXCEPTION 'Blocked target reported'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.unblocked','yes',true);
 r:=public.fan_group_scoped_report_post('women',club,g,approved_id,'harassment');
 IF r->>'status'<>'recorded' OR (r->>'userId')::uuid IS DISTINCT FROM co OR (SELECT count(*) FROM private.fan_group_scoped_post_reports)<>2 THEN RAISE EXCEPTION 'Scoped report receipt mismatch'; END IF;
 IF NOT EXISTS(SELECT FROM private.fan_group_scoped_read_posts WHERE id=approved_id AND group_id=g) THEN RAISE EXCEPTION 'Report automatically removed post'; END IF;
 DELETE FROM private.fan_group_scoped_publications WHERE submission_id=approved_id;
 IF EXISTS(SELECT FROM private.fan_group_scoped_post_reports WHERE scoped_target_id=approved_id) THEN RAISE EXCEPTION 'Report survived publication erasure'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_table_privilege(x.name,'private.fan_group_scoped_post_reports','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(x.name,'private.fan_group_scoped_report_post(text,uuid,uuid,uuid,text)','EXECUTE') OR has_function_privilege(x.name,'public.fan_group_scoped_report_post(text,uuid,uuid,uuid,text)','EXECUTE')) THEN RAISE EXCEPTION 'Report ACL leak'; END IF;
 RAISE NOTICE 'Scoped post reporting, retry, privacy, source binding, erasure and ACL passed';
END $post_reports$;
ROLLBACK TO SAVEPOINT post_report_fixture;
RELEASE SAVEPOINT post_report_fixture;
SAVEPOINT comment_report_fixture;
DO $comment_reports$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; fan uuid:='44444444-4444-4444-8444-444444444444'; co uuid:='55555555-5555-4555-8555-555555555555'; parent uuid:='10000000-0000-4000-8000-000000000003'; legacy_comment uuid:='20000000-0000-4000-8000-000000000002'; g uuid; approved_id uuid; comment_id uuid; rejected_id uuid; r jsonb;
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 SELECT id INTO STRICT approved_id FROM private.fan_group_scoped_submissions WHERE group_id=g AND body='Fixture post';
 SELECT id INTO STRICT comment_id FROM private.fan_group_scoped_submissions WHERE group_id=g AND body='Publication comment fixture';
 SELECT id INTO STRICT rejected_id FROM private.fan_group_scoped_submissions WHERE group_id=g AND body='Fixture comment';
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 PERFORM set_config('fixture.actor',fan::text,true);
 BEGIN PERFORM public.fan_group_scoped_report_comment('women',club,g,parent,legacy_comment,'spam'); RAISE EXCEPTION 'Nonmember comment report'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 r:=public.fan_group_scoped_report_comment('women',club,g,parent,legacy_comment,'spam');
 IF r->>'status'<>'recorded' OR (r->>'commentId')::uuid IS DISTINCT FROM legacy_comment OR public.fan_group_scoped_report_comment('women',club,g,parent,legacy_comment,'spam') IS DISTINCT FROM r THEN RAISE EXCEPTION 'Legacy comment report mismatch'; END IF;
 BEGIN PERFORM public.fan_group_scoped_report_comment('women',club,g,parent,comment_id,'spam'); RAISE EXCEPTION 'Self comment report'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',co::text,true);
 BEGIN PERFORM public.fan_group_scoped_report_comment('women',club,g,approved_id,comment_id,'spam'); RAISE EXCEPTION 'Wrong parent report'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.fan_group_scoped_report_comment('women',club,g,parent,rejected_id,'spam'); RAISE EXCEPTION 'Rejected comment report'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.unblocked','no',true);
 BEGIN PERFORM public.fan_group_scoped_report_comment('women',club,g,parent,comment_id,'spam'); RAISE EXCEPTION 'Blocked comment report'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.unblocked','yes',true);
 r:=public.fan_group_scoped_report_comment('women',club,g,parent,comment_id,'harassment');
 IF (r->>'userId')::uuid IS DISTINCT FROM co OR (r->>'commentId')::uuid IS DISTINCT FROM comment_id THEN RAISE EXCEPTION 'Scoped comment report mismatch'; END IF;
 PERFORM public.fan_group_scoped_report_post('women',club,g,approved_id,'spam');
 IF private.fan_group_scoped_report_count(co)<>2 THEN RAISE EXCEPTION 'Shared report count mismatch'; END IF;
 IF NOT EXISTS(SELECT FROM private.fan_group_scoped_read_comments WHERE id=comment_id AND group_id=g) THEN RAISE EXCEPTION 'Report automatically removed comment'; END IF;
 BEGIN
  INSERT INTO private.fan_group_scoped_comment_reports(group_id,reporter_id,post_id,target_id,scoped_target_id,reason) VALUES(g,fan,parent,approved_id,approved_id,'spam');
  RAISE EXCEPTION 'Post accepted as comment report';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 -- Exercise the independent post-report foreign key directly. The endpoint
 -- checks are insufficient if a privileged writer can misbind a target.
 BEGIN
  INSERT INTO private.fan_group_scoped_post_reports(group_id,reporter_id,target_id,scoped_target_id,reason)
  VALUES(g,fan,comment_id,comment_id,'spam');
  RAISE EXCEPTION 'Comment accepted as post report';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN
  INSERT INTO private.fan_group_scoped_post_reports(group_id,reporter_id,target_id,scoped_target_id,reason)
  SELECT id,fan,approved_id,approved_id,'spam' FROM private.fan_group_scoped_identity WHERE men_team_id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  IF NOT FOUND THEN RAISE EXCEPTION 'Missing cross-directory group fixture'; END IF;
  RAISE EXCEPTION 'Cross-group scoped post report accepted';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 BEGIN
  INSERT INTO private.fan_group_scoped_comment_reports(group_id,reporter_id,post_id,target_id,scoped_target_id,reason)
  VALUES(g,fan,approved_id,comment_id,comment_id,'spam');
  RAISE EXCEPTION 'Wrong parent accepted by independent comment report FK';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
 DELETE FROM private.fan_group_scoped_publications WHERE submission_id=comment_id;
 IF EXISTS(SELECT FROM private.fan_group_scoped_comment_reports WHERE scoped_target_id=comment_id) THEN RAISE EXCEPTION 'Comment report survived erasure'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_table_privilege(x.name,'private.fan_group_scoped_comment_reports','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(x.name,'private.fan_group_scoped_report_comment(text,uuid,uuid,uuid,uuid,text)','EXECUTE') OR has_function_privilege(x.name,'public.fan_group_scoped_report_comment(text,uuid,uuid,uuid,uuid,text)','EXECUTE') OR has_function_privilege(x.name,'private.fan_group_scoped_report_count(uuid)','EXECUTE')) THEN RAISE EXCEPTION 'Comment report ACL leak'; END IF;
 RAISE NOTICE 'Comment report visibility, exact parent, shared quota count, typed target, erasure and ACL passed';
END $comment_reports$;
ROLLBACK TO SAVEPOINT comment_report_fixture;
RELEASE SAVEPOINT comment_report_fixture;
SAVEPOINT report_review_fixture;
DO $report_review$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; fan uuid:='44444444-4444-4444-8444-444444444444'; co uuid:='55555555-5555-4555-8555-555555555555'; owner_id uuid:='22222222-2222-4222-8222-222222222222'; other_owner uuid:='11111111-1111-4111-8111-111111111111'; parent uuid:='10000000-0000-4000-8000-000000000003'; legacy_comment uuid:='20000000-0000-4000-8000-000000000002'; g uuid; post_report uuid; comment_report uuid; r jsonb;
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 post_report:=(public.fan_group_scoped_report_post('women',club,g,parent,'spam')->>'reportId')::uuid;
 comment_report:=(public.fan_group_scoped_report_comment('women',club,g,parent,legacy_comment,'harassment')->>'reportId')::uuid;
 BEGIN PERFORM public.fan_group_scoped_report_queue('women',club,g,20); RAISE EXCEPTION 'Ordinary fan reviewed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',other_owner::text,true);
 BEGIN PERFORM public.fan_group_scoped_report_decide('women',club,g,'post',post_report,'dismissed'); RAISE EXCEPTION 'Foreign owner decided'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'appoint_co_moderator',co);
 PERFORM set_config('fixture.actor',co::text,true);
 BEGIN PERFORM public.fan_group_scoped_report_queue('women',club,g,20); RAISE EXCEPTION 'Co moderator gained report authority'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 r:=public.fan_group_scoped_report_queue('women',club,g,20);
 r:=public.fan_group_scoped_report_queue_for_club('women',club,'pending',20);
 IF jsonb_array_length(r->'reports')<>2 OR r->>'mode'<>'pending'
 OR EXISTS(SELECT FROM jsonb_array_elements(r->'reports') j WHERE j ? 'reporterId' OR j ? 'reporter_id' OR NOT(j ? 'body'))
 THEN RAISE EXCEPTION 'Client report queue privacy or preview mismatch'; END IF;

 IF jsonb_array_length(r->'reports')<>2 OR EXISTS(SELECT FROM jsonb_array_elements(r->'reports') j WHERE j ? 'reporterId' OR j ? 'reporter_id') THEN RAISE EXCEPTION 'Report queue privacy or count mismatch'; END IF;
 r:=public.fan_group_scoped_report_decide('women',club,g,'post',post_report,'dismissed');
 IF r->>'decision'<>'dismissed' OR (r->>'removed')::boolean IS NOT FALSE OR public.fan_group_scoped_report_decide('women',club,g,'post',post_report,'dismissed') IS DISTINCT FROM r THEN RAISE EXCEPTION 'Report decision receipt mismatch'; END IF;
 BEGIN PERFORM public.fan_group_scoped_report_decide('women',club,g,'post',post_report,'escalated_for_removal'); RAISE EXCEPTION 'Conflicting decision accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.fan_group_scoped_report_decide('women',club,g,'comment',comment_report,'escalated_for_removal');
 r:=public.fan_group_scoped_report_queue_for_club('women',club,'escalated',20);
 IF jsonb_array_length(r->'reports')<>1 OR (r->'reports'->0->>'reportId')::uuid IS DISTINCT FROM comment_report THEN RAISE EXCEPTION 'Escalated queue mismatch'; END IF;

 IF jsonb_array_length(public.fan_group_scoped_report_queue('women',club,g,20)->'reports')<>0 OR NOT EXISTS(SELECT FROM private.fan_group_scoped_read_comments WHERE id=legacy_comment AND group_id=g) THEN RAISE EXCEPTION 'Resolved queue or premature removal mismatch'; END IF;
 PERFORM set_config('fixture.mfa','no',true);
 BEGIN PERFORM public.fan_group_scoped_report_queue('women',club,g,20); RAISE EXCEPTION 'MFA bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.mfa','yes',true);
 UPDATE public.profile_claim_requests SET status='rejected' WHERE entity_id=club AND requester_id=owner_id;
 BEGIN PERFORM public.fan_group_scoped_report_decide('women',club,g,'post',post_report,'dismissed'); RAISE EXCEPTION 'Revoked owner replay'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 DELETE FROM private.fan_group_scoped_comment_reports WHERE id=comment_report;
 IF EXISTS(SELECT FROM private.fan_group_scoped_report_decisions WHERE kind='comment' AND report_id=comment_report) THEN RAISE EXCEPTION 'Report decision survived source erasure'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_table_privilege(x.name,'private.fan_group_scoped_report_decisions','SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege(x.name,'private.fan_group_scoped_reviewable_reports','SELECT') OR has_function_privilege(x.name,'private.fan_group_scoped_report_reviewer(text,uuid,uuid)','EXECUTE') OR has_function_privilege(x.name,'private.fan_group_scoped_report_queue(text,uuid,uuid,integer)','EXECUTE') OR has_function_privilege(x.name,'public.fan_group_scoped_report_queue(text,uuid,uuid,integer)','EXECUTE') OR has_function_privilege(x.name,'private.fan_group_scoped_report_decide(text,uuid,uuid,text,uuid,text)','EXECUTE') OR has_function_privilege(x.name,'public.fan_group_scoped_report_decide(text,uuid,uuid,text,uuid,text)','EXECUTE')) THEN RAISE EXCEPTION 'Report review ACL leak'; END IF;
 RAISE NOTICE 'Report review, privacy, exact authority, immutable decisions, revocation, erasure and ACL passed';
END $report_review$;
ROLLBACK TO SAVEPOINT report_review_fixture;
RELEASE SAVEPOINT report_review_fixture;
SAVEPOINT publication_queue_fixture;
DO $publication_queue$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; owner_id uuid:='22222222-2222-4222-8222-222222222222'; fan uuid:='44444444-4444-4444-8444-444444444444'; g uuid; r jsonb;
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 PERFORM set_config('fixture.actor',fan::text,true);
 BEGIN PERFORM public.fan_group_scoped_publication_queue_for_club('women',club,20); RAISE EXCEPTION 'Fan publication queue exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 r:=public.fan_group_scoped_publication_queue_for_club('women',club,20);
 IF (r->>'groupId')::uuid IS DISTINCT FROM g OR (r->>'userId')::uuid IS DISTINCT FROM owner_id OR jsonb_typeof(r->'submissions') IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Publication queue scope mismatch'; END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements(r->'submissions') j JOIN private.fan_group_scoped_publications pub ON pub.submission_id=(j->>'id')::uuid) THEN RAISE EXCEPTION 'Already published item queued'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) roles(name) WHERE has_function_privilege(roles.name,'public.fan_group_scoped_publication_queue_for_club(text,uuid,integer)','EXECUTE')) THEN RAISE EXCEPTION 'Publication queue ACL leak'; END IF;
END $publication_queue$;
ROLLBACK TO SAVEPOINT publication_queue_fixture;
RELEASE SAVEPOINT publication_queue_fixture;
SAVEPOINT removal_fixture;
DO $removal$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; fan uuid:='44444444-4444-4444-8444-444444444444'; co uuid:='55555555-5555-4555-8555-555555555555'; owner_id uuid:='22222222-2222-4222-8222-222222222222'; parent uuid:='10000000-0000-4000-8000-000000000003'; legacy_comment uuid:='20000000-0000-4000-8000-000000000002'; g uuid; approved_id uuid; report_post uuid; report_comment uuid; r jsonb;
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 SELECT id INTO STRICT approved_id FROM private.fan_group_scoped_submissions WHERE group_id=g AND body='Fixture post';
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 report_comment:=(public.fan_group_scoped_report_comment('women',club,g,parent,legacy_comment,'spam')->>'reportId')::uuid;
 PERFORM set_config('fixture.actor',co::text,true);
 report_post:=(public.fan_group_scoped_report_post('women',club,g,approved_id,'spam')->>'reportId')::uuid;
 BEGIN PERFORM private.fan_group_scoped_remove_reported('women',club,g,'post',report_post); RAISE EXCEPTION 'Fan removed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 BEGIN PERFORM private.fan_group_scoped_remove_reported('women',club,g,'post',report_post); RAISE EXCEPTION 'Unreviewed report removed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM public.fan_group_scoped_report_decide('women',club,g,'post',report_post,'escalated_for_removal');
 PERFORM public.fan_group_scoped_report_decide('women',club,g,'comment',report_comment,'escalated_for_removal');
 r:=private.fan_group_scoped_remove_reported('women',club,g,'post',report_post);
 IF public.fan_group_scoped_remove_reported('women',club,g,'post',report_post) IS DISTINCT FROM (r||jsonb_build_object('reportId',report_post)) THEN RAISE EXCEPTION 'Client removal receipt mismatch'; END IF;

 IF r->>'status'<>'removed' OR (r->>'targetId')::uuid IS DISTINCT FROM approved_id OR private.fan_group_scoped_remove_reported('women',club,g,'post',report_post) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Removal receipt mismatch'; END IF;
 PERFORM private.fan_group_scoped_remove_reported('women',club,g,'comment',report_comment);
 IF EXISTS(SELECT FROM private.fan_group_scoped_read_posts WHERE id=approved_id) OR EXISTS(SELECT FROM private.fan_group_scoped_read_comments WHERE id=legacy_comment) THEN RAISE EXCEPTION 'Removed content still visible'; END IF;
 IF NOT EXISTS(SELECT FROM public.team_fan_group_comments WHERE id=legacy_comment) OR NOT EXISTS(SELECT FROM private.fan_group_scoped_publications WHERE submission_id=approved_id) THEN RAISE EXCEPTION 'Removal destroyed evidence'; END IF;
 BEGIN PERFORM private.fan_group_scoped_publish_text('women',club,g,approved_id); RAISE EXCEPTION 'Removed post republished'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',co::text,true);
 BEGIN PERFORM public.fan_group_scoped_submit_text('women',club,g,'comment',approved_id,gen_random_uuid(),'Removed parent reply'); RAISE EXCEPTION 'Removed parent accepted reply'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.fan_group_scoped_history_comments('women',club,g,approved_id,20); RAISE EXCEPTION 'Removed parent opened'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 DELETE FROM private.fan_group_scoped_post_reports WHERE id=report_post;
 IF EXISTS(SELECT FROM private.fan_group_scoped_read_posts WHERE id=approved_id) OR NOT EXISTS(SELECT FROM private.fan_group_scoped_removals WHERE target_id=approved_id) THEN RAISE EXCEPTION 'Report erasure restored content'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_table_privilege(x.name,'private.fan_group_scoped_removals','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(x.name,'private.fan_group_scoped_remove_reported(text,uuid,uuid,text,uuid)','EXECUTE')) THEN RAISE EXCEPTION 'Removal ACL leak'; END IF;
 RAISE NOTICE 'Scoped removal, exact authorization, retained evidence, parent denial, replay and report erasure passed';
END $removal$;
ROLLBACK TO SAVEPOINT removal_fixture;
RELEASE SAVEPOINT removal_fixture;
SAVEPOINT media_reservation_fixture;
DO $media_reservation$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; fan uuid:='44444444-4444-4444-8444-444444444444'; co uuid:='55555555-5555-4555-8555-555555555555'; owner_id uuid:='22222222-2222-4222-8222-222222222222'; g uuid; q uuid; media uuid; r jsonb;
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 SELECT s.id INTO q FROM private.fan_group_scoped_submissions s WHERE s.group_id=g AND s.author_id=fan AND s.body='Fixture quota' AND NOT EXISTS(SELECT FROM private.fan_group_scoped_submission_decisions d WHERE d.submission_id=s.id) LIMIT 1;
 IF q IS NULL THEN RAISE EXCEPTION 'Missing media fixture'; END IF;
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 r:=private.fan_group_scoped_reserve_media('women',club,g,q,'image/png',1000);
 media:=(r->>'mediaId')::uuid;
 IF r->>'status'<>'reserved' OR private.fan_group_scoped_reserve_media('women',club,g,q,'image/png',1000) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Media retry mismatch'; END IF;
 BEGIN PERFORM private.fan_group_scoped_reserve_media('women',club,g,q,'video/mp4',1000); RAISE EXCEPTION 'Media type changed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM private.fan_group_scoped_reserve_media('women',club,g,q,'image/png',4194305); RAISE EXCEPTION 'Oversized image accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM set_config('fixture.actor',co::text,true);
 BEGIN PERFORM private.fan_group_scoped_reserve_media('women',club,g,q,'image/png',1000); RAISE EXCEPTION 'Foreign owner reservation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 PERFORM private.fan_group_scoped_review_decide('women',club,g,q,'approved_for_publication');
 BEGIN PERFORM private.fan_group_scoped_publish_text('women',club,g,q); RAISE EXCEPTION 'Unverified media published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 DELETE FROM private.fan_group_scoped_submissions WHERE id=q;
 IF EXISTS(SELECT FROM private.fan_group_scoped_media_reservations WHERE media_id=media) OR NOT EXISTS(SELECT FROM private.fan_group_scoped_media_cleanup WHERE media_id=media AND author_id=fan) THEN RAISE EXCEPTION 'Media cleanup locator lost'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_table_privilege(x.name,'private.fan_group_scoped_media_cleanup','SELECT,INSERT,UPDATE,DELETE') OR has_table_privilege(x.name,'private.fan_group_scoped_media_reservations','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(x.name,'private.fan_group_scoped_reserve_media(text,uuid,uuid,uuid,text,bigint)','EXECUTE')) THEN RAISE EXCEPTION 'Media ACL leak'; END IF;
 RAISE NOTICE 'Media reservation, publication fence, cleanup inventory and ACL rehearsal passed';
END $media_reservation$;
ROLLBACK TO SAVEPOINT media_reservation_fixture;
RELEASE SAVEPOINT media_reservation_fixture;
SAVEPOINT atomic_photo_fixture;
DO $atomic_photo$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; co uuid:='55555555-5555-4555-8555-555555555555'; owner_id uuid:='22222222-2222-4222-8222-222222222222'; g uuid; req uuid:=gen_random_uuid(); r jsonb; q uuid; m uuid; h text:=repeat('a',64); plain uuid:=gen_random_uuid();
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 PERFORM set_config('fixture.role','authenticated',true);
 PERFORM set_config('fixture.actor',co::text,true);
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 PERFORM public.fan_group_scoped_submit_text('women',club,g,'post',NULL,plain,'Plain fixture');
 BEGIN PERFORM public.fan_group_scoped_submit_photo('women',club,g,plain,'Plain fixture','image/png',1000,h); RAISE EXCEPTION 'Text request converted to media'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 r:=public.fan_group_scoped_submit_photo('women',club,g,req,'Photo caption','image/png',1000,h);
 q:=(r->>'submissionId')::uuid;m:=(r->>'mediaId')::uuid;
 IF r->>'attemptState'<>'reserved' OR public.fan_group_scoped_submit_photo('women',club,g,req,'Photo caption','image/png',1000,h) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Atomic photo retry mismatch'; END IF;
 BEGIN PERFORM public.fan_group_scoped_submit_photo('women',club,g,req,'Photo caption','image/png',1000,repeat('b',64)); RAISE EXCEPTION 'Photo digest swapped'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 IF public.fan_group_scoped_assert_photo_upload('women',club,g,q,m,h,'reserved') IS NOT TRUE THEN RAISE EXCEPTION 'Photo caller proof missing'; END IF;
 BEGIN PERFORM public.fan_group_scoped_photo_worker(m,g,co,q,h,'begin'); RAISE EXCEPTION 'Fan invoked worker'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 BEGIN PERFORM private.fan_group_scoped_review_decide('women',club,g,q,'approved_for_publication'); RAISE EXCEPTION 'Unstaged photo approved'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',co::text,true);
 PERFORM set_config('fixture.role','service_role',true);
 IF public.fan_group_scoped_photo_worker(m,g,co,q,h,'begin') IS NOT TRUE OR public.fan_group_scoped_photo_worker(m,g,co,q,h,'begin') IS NOT FALSE OR public.fan_group_scoped_photo_worker(m,g,co,q,repeat('b',64),'staged') IS NOT FALSE THEN RAISE EXCEPTION 'One-shot or digest worker fence failed'; END IF;
 IF public.fan_group_scoped_photo_worker(m,g,co,q,h,'assert') IS NOT TRUE OR public.fan_group_scoped_photo_worker(m,g,co,q,h,'staged') IS NOT TRUE OR public.fan_group_scoped_photo_worker(m,g,co,q,h,'staged') IS NOT FALSE THEN RAISE EXCEPTION 'Worker acknowledgement mismatch'; END IF;
 PERFORM set_config('fixture.role','authenticated',true);
 PERFORM set_config('fixture.actor',owner_id::text,true);
 PERFORM private.fan_group_scoped_review_decide('women',club,g,q,'approved_for_publication');
 IF (public.fan_group_scoped_photo_read_proof('women',club,g,q,'review')->>'mediaId')::uuid IS DISTINCT FROM m THEN RAISE EXCEPTION 'Reviewer proof missing'; END IF;
 PERFORM set_config('fixture.actor',co::text,true);
 BEGIN PERFORM public.fan_group_scoped_photo_read_proof('women',club,g,q,'member'); RAISE EXCEPTION 'Pending photo exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 PERFORM private.fan_group_scoped_publish_text('women',club,g,q);
 PERFORM set_config('fixture.actor',co::text,true);
 IF (public.fan_group_scoped_photo_read_proof('women',club,g,q,'member')->>'mediaId')::uuid IS DISTINCT FROM m THEN RAISE EXCEPTION 'Published photo proof missing'; END IF;
 BEGIN PERFORM public.fan_group_scoped_photo_read_proof('men',club,g,q,'member'); RAISE EXCEPTION 'Foreign directory photo exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_table_privilege(x.name,'private.fan_group_scoped_verified_photos','SELECT') OR has_function_privilege(x.name,'public.fan_group_scoped_photo_read_proof(text,uuid,uuid,uuid,text)','EXECUTE')) THEN RAISE EXCEPTION 'Photo read ACL leak'; END IF;
 DELETE FROM private.fan_group_scoped_submissions WHERE id=q;
 IF NOT EXISTS(SELECT FROM private.fan_group_scoped_photo_attempts WHERE media_id=m AND state='staged_verified' AND sha256=h) OR NOT EXISTS(SELECT FROM private.fan_group_scoped_media_cleanup WHERE media_id=m) THEN RAISE EXCEPTION 'Attempt or cleanup inventory lost'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_table_privilege(x.name,'private.fan_group_scoped_photo_attempts','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(x.name,'public.fan_group_scoped_photo_worker(uuid,uuid,uuid,uuid,text,text)','EXECUTE') OR has_function_privilege(x.name,'public.fan_group_scoped_submit_photo(text,uuid,uuid,uuid,text,text,bigint,text)','EXECUTE') OR has_function_privilege(x.name,'public.fan_group_scoped_assert_photo_upload(text,uuid,uuid,uuid,uuid,text,text)','EXECUTE')) THEN RAISE EXCEPTION 'Photo attempt ACL leak'; END IF;
 RAISE NOTICE 'Atomic photo submission, one-shot digest worker, publication fence and durable cleanup passed';
END $atomic_photo$;
ROLLBACK TO SAVEPOINT atomic_photo_fixture;
RELEASE SAVEPOINT atomic_photo_fixture;
SAVEPOINT pin_fixture;
DO $pin$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; fan uuid:='44444444-4444-4444-8444-444444444444'; co uuid:='55555555-5555-4555-8555-555555555555'; owner_id uuid:='22222222-2222-4222-8222-222222222222'; other_owner uuid:='11111111-1111-4111-8111-111111111111'; legacy uuid:='10000000-0000-4000-8000-000000000003'; g uuid; fresh uuid; report uuid; ts timestamptz; before_page jsonb;
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 SELECT id INTO STRICT fresh FROM private.fan_group_scoped_submissions WHERE group_id=g AND body='Fixture post';
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 BEGIN PERFORM public.fan_group_scoped_set_pin('women',club,g,fresh,'pin'); RAISE EXCEPTION 'Fan pinned'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',other_owner::text,true);
 BEGIN PERFORM public.fan_group_scoped_set_pin('women',club,g,fresh,'pin'); RAISE EXCEPTION 'Foreign owner pinned'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',co::text,true);
 before_page:=public.fan_group_scoped_history_posts('women',club,g,20);
 report:=(public.fan_group_scoped_report_post('women',club,g,fresh,'spam')->>'reportId')::uuid;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 PERFORM public.fan_group_scoped_set_pin('women',club,g,legacy,'pin');
 SELECT pinned_at INTO STRICT ts FROM private.fan_group_scoped_pins WHERE group_id=g;
 IF (public.fan_group_scoped_pin_queue('women',club)->>'pinnedPostId')::uuid IS DISTINCT FROM legacy OR (public.fan_group_scoped_pin_queue('women',club)->>'pinVersion')::timestamptz IS DISTINCT FROM ts THEN RAISE EXCEPTION 'Moderator pin queue mismatch'; END IF;
 BEGIN PERFORM public.fan_group_scoped_change_pin('women',club,g,fresh,'pin',NULL); RAISE EXCEPTION 'Stale pin overwrote current pin'; EXCEPTION WHEN serialization_failure THEN NULL; END;
 PERFORM public.fan_group_scoped_change_pin('women',club,g,legacy,'pin',ts);
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_function_privilege(x.name,'public.fan_group_scoped_pin_queue(text,uuid,timestamptz,uuid)','EXECUTE') OR has_function_privilege(x.name,'public.fan_group_scoped_change_pin(text,uuid,uuid,uuid,text,timestamptz)','EXECUTE')) THEN RAISE EXCEPTION 'Pin management ACL leak'; END IF;

 PERFORM public.fan_group_scoped_set_pin('women',club,g,legacy,'pin');
 IF (SELECT pinned_at FROM private.fan_group_scoped_pins WHERE group_id=g) IS DISTINCT FROM ts THEN RAISE EXCEPTION 'Pin retry changed timestamp'; END IF;
 PERFORM public.fan_group_scoped_set_pin('women',club,g,fresh,'pin');
 PERFORM public.fan_group_scoped_set_pin('women',club,g,legacy,'unpin');
 IF NOT EXISTS(SELECT FROM private.fan_group_scoped_pins WHERE group_id=g AND target_id=fresh) THEN RAISE EXCEPTION 'Stale unpin cleared new pin'; END IF;
 PERFORM set_config('fixture.actor',co::text,true);
 IF (public.fan_group_scoped_get_pin('women',club,g)->'post'->>'id')::uuid IS DISTINCT FROM fresh OR public.fan_group_scoped_history_posts('women',club,g,20) IS DISTINCT FROM before_page THEN RAISE EXCEPTION 'Pin visibility or chronology mismatch'; END IF;
 PERFORM set_config('fixture.unblocked','no',true);
 IF public.fan_group_scoped_get_pin('women',club,g)->'post' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'Blocked pin visible'; END IF;
 PERFORM set_config('fixture.unblocked','yes',true);
 PERFORM set_config('fixture.actor',owner_id::text,true);
 PERFORM public.fan_group_scoped_set_pin('women',club,g,fresh,'unpin');
 IF EXISTS(SELECT FROM private.fan_group_scoped_pins WHERE group_id=g) THEN RAISE EXCEPTION 'Unpin failed'; END IF;
 PERFORM public.fan_group_scoped_set_pin('women',club,g,fresh,'pin');
 PERFORM public.fan_group_scoped_report_decide('women',club,g,'post',report,'escalated_for_removal');
 PERFORM private.fan_group_scoped_remove_reported('women',club,g,'post',report);
 IF EXISTS(SELECT FROM private.fan_group_scoped_pins WHERE group_id=g) THEN RAISE EXCEPTION 'Removal failed to clear pin'; END IF;
 BEGIN PERFORM public.fan_group_scoped_set_pin('women',club,g,fresh,'pin'); RAISE EXCEPTION 'Removed post pinned'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',co::text,true);
 IF public.fan_group_scoped_get_pin('women',club,g)->'post' IS DISTINCT FROM 'null'::jsonb THEN RAISE EXCEPTION 'Removed pin readable'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_table_privilege(x.name,'private.fan_group_scoped_pins','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(x.name,'private.fan_group_scoped_clear_removed_pin()','EXECUTE') OR has_function_privilege(x.name,'public.fan_group_scoped_set_pin(text,uuid,uuid,uuid,text)','EXECUTE') OR has_function_privilege(x.name,'public.fan_group_scoped_get_pin(text,uuid,uuid)','EXECUTE') OR has_function_privilege(x.name,'private.fan_group_scoped_set_pin(text,uuid,uuid,uuid,text)','EXECUTE') OR has_function_privilege(x.name,'private.fan_group_scoped_get_pin(text,uuid,uuid)','EXECUTE')) THEN RAISE EXCEPTION 'Pin ACL leak'; END IF;
 RAISE NOTICE 'Scoped pin replacement, retry, stale unpin, chronological history, block, removal and ACL checks passed';
END $pin$;
ROLLBACK TO SAVEPOINT pin_fixture;
RELEASE SAVEPOINT pin_fixture;
SAVEPOINT video_attempt_fixture;
DO $$ BEGIN PERFORM set_config('fixture.role','authenticated',true); BEGIN PERFORM public.fan_group_scoped_video_work(gen_random_uuid()); RAISE EXCEPTION 'Member invoked video worker lease'; EXCEPTION WHEN insufficient_privilege THEN NULL; END; IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_function_privilege(x.name,'public.fan_group_scoped_video_work(uuid)','EXECUTE')) THEN RAISE EXCEPTION 'Video worker lease ACL leak'; END IF; END $$;
DO $video_attempt$
DECLARE club uuid:='99999999-9999-4999-8999-999999999999'; co uuid:='55555555-5555-4555-8555-555555555555'; owner_id uuid:='22222222-2222-4222-8222-222222222222'; g uuid; req uuid:=gen_random_uuid(); plain uuid:=gen_random_uuid(); discard_req uuid:=gen_random_uuid(); q uuid; m uuid; r jsonb; proof jsonb; h text:=repeat('a',64);
BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id=club;
 PERFORM set_config('fixture.role','authenticated',true);
 PERFORM set_config('fixture.actor',co::text,true);
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.unblocked','yes',true);
 IF public.fan_group_scoped_discard_video('women',club,g,discard_req,'Unconfirmed video',1000,h) IS NOT TRUE
 THEN RAISE EXCEPTION 'Unconfirmed request could not be discarded'; END IF;
 r:=public.fan_group_scoped_submit_video('women',club,g,discard_req,'Unconfirmed video',1000,h);
 q:=(r->>'submissionId')::uuid;m:=(r->>'mediaId')::uuid;
 IF public.fan_group_scoped_discard_video('women',club,g,discard_req,'Unconfirmed video',1000,h) IS NOT TRUE
 OR public.fan_group_scoped_video_source_proof('women',club,g,q,m,h,'unissued') IS NOT FALSE
 OR NOT EXISTS(SELECT FROM private.fan_group_scoped_media_cleanup WHERE media_id=m)
 THEN RAISE EXCEPTION 'Discarded upload resumed or its cleanup was lost'; END IF;
 PERFORM set_config('fixture.role','service_role',true);
 IF public.fan_group_scoped_video_work(m) IS NOT NULL
 OR public.fan_group_scoped_video_advance(m,g,co,q,h,'reserved','creating') IS NOT FALSE
 THEN RAISE EXCEPTION 'Discarded upload remained eligible for processing'; END IF;
 PERFORM set_config('fixture.role','authenticated',true);
 PERFORM set_config('fixture.actor',owner_id::text,true);
 IF EXISTS(SELECT FROM jsonb_array_elements(private.fan_group_scoped_review_queue('women',club,g,50)->'submissions') item WHERE item->>'id'=q::text)
 THEN RAISE EXCEPTION 'Discarded upload reached the review queue'; END IF;
 PERFORM set_config('fixture.actor',co::text,true);
 PERFORM public.fan_group_scoped_submit_text('women',club,g,'post',NULL,plain,'Video plain fixture');
 BEGIN PERFORM public.fan_group_scoped_submit_video('women',club,g,plain,'Video plain fixture',1000,h); RAISE EXCEPTION 'Plain post converted to video'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 r:=public.fan_group_scoped_submit_video('women',club,g,req,'Video caption',1000,h);
 q:=(r->>'submissionId')::uuid;m:=(r->>'mediaId')::uuid;
 IF r->>'attemptState'<>'reserved' OR public.fan_group_scoped_submit_video('women',club,g,req,'Video caption',1000,h) IS DISTINCT FROM r THEN RAISE EXCEPTION 'Video retry mismatch'; END IF;
 BEGIN PERFORM public.fan_group_scoped_submit_video('women',club,g,req,'Video caption',1000,repeat('b',64)); RAISE EXCEPTION 'Digest changed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.fan_group_scoped_video_advance(m,g,co,q,h,'reserved','creating'); RAISE EXCEPTION 'Fan worker invocation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF public.fan_group_scoped_video_source_proof('women',club,g,q,m,h,'unissued') IS NOT TRUE THEN RAISE EXCEPTION 'Source proof missing'; END IF;
 BEGIN PERFORM public.fan_group_scoped_video_source_ticket(m,g,co,q,h,'begin'); RAISE EXCEPTION 'Fan source worker invocation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.role','service_role',true);
 IF public.fan_group_scoped_video_source_ticket(m,g,co,q,h,'issued') IS NOT FALSE OR public.fan_group_scoped_video_source_ticket(m,g,co,q,h,'begin') IS NOT TRUE OR public.fan_group_scoped_video_source_ticket(m,g,co,q,h,'begin') IS NOT FALSE OR public.fan_group_scoped_video_source_ticket(m,g,co,q,h,'issued') IS NOT TRUE OR public.fan_group_scoped_video_source_ticket(m,g,co,q,h,'issued') IS NOT FALSE THEN RAISE EXCEPTION 'Source ticket fence failed'; END IF;
 IF public.fan_group_scoped_video_source_ready(m) IS NOT TRUE THEN RAISE EXCEPTION 'Source readiness missing'; END IF;
 PERFORM set_config('fixture.role','authenticated',true);
 IF public.fan_group_scoped_video_source_proof('women',club,g,q,m,h,'issued') IS NOT TRUE OR public.fan_group_scoped_video_source_proof('women',club,g,q,m,repeat('b',64),'issued') IS NOT FALSE THEN RAISE EXCEPTION 'Source proof binding failed'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_function_privilege(x.name,'public.fan_group_scoped_video_source_proof(text,uuid,uuid,uuid,uuid,text,text)','EXECUTE') OR has_function_privilege(x.name,'public.fan_group_scoped_video_source_ticket(uuid,uuid,uuid,uuid,text,text)','EXECUTE')) THEN RAISE EXCEPTION 'Video source ACL leak'; END IF;

 PERFORM set_config('fixture.role','service_role',true);
 IF public.fan_group_scoped_video_advance(m,g,co,q,h,'reserved','issued','upload_001') IS NOT FALSE OR public.fan_group_scoped_video_advance(m,g,co,q,h,'reserved','creating') IS NOT TRUE OR public.fan_group_scoped_video_advance(m,g,co,q,h,'reserved','creating') IS NOT FALSE THEN RAISE EXCEPTION 'Video worker CAS failed'; END IF;
 IF public.fan_group_scoped_video_advance(m,g,co,q,h,'creating','issued','upload_001') IS NOT TRUE OR public.fan_group_scoped_video_advance(m,g,co,q,h,'issued','transferring') IS NOT TRUE OR public.fan_group_scoped_video_advance(m,g,co,q,h,'transferring','transferred') IS NOT TRUE OR public.fan_group_scoped_video_advance(m,g,co,q,h,'transferred','moderation_creating','asset_001','playback_001') IS NOT TRUE OR public.fan_group_scoped_video_advance(m,g,co,q,h,'moderation_creating','moderation_submitted','moderation_001') IS NOT TRUE OR public.fan_group_scoped_video_advance(m,g,co,q,h,'moderation_submitted','human_review') IS NOT TRUE THEN RAISE EXCEPTION 'Video state transition failed'; END IF;
 PERFORM set_config('fixture.role','authenticated',true);
 IF public.fan_group_scoped_discard_video('women',club,g,req,'Video caption',1000,h) IS NOT FALSE
 THEN RAISE EXCEPTION 'Client discarded processing media'; END IF;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 BEGIN PERFORM private.fan_group_scoped_review_decide('women',club,g,q,'approved_for_publication'); RAISE EXCEPTION 'Video approved before playback acceptance'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.fan_group_scoped_video_read_proof('women',club,g,q,'review'); RAISE EXCEPTION 'Held video readable'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE private.fan_group_scoped_video_release SET playback_accepted=true;
 IF public.fan_group_scoped_video_read_proof('women',club,g,q,'review')->>'mediaId'<>m::text THEN RAISE EXCEPTION 'Reviewer playback missing'; END IF;
 PERFORM set_config('fixture.actor',co::text,true);
 BEGIN PERFORM public.fan_group_scoped_video_read_proof('women',club,g,q,'member'); RAISE EXCEPTION 'Unpublished video exposed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',owner_id::text,true);
 PERFORM private.fan_group_scoped_review_decide('women',club,g,q,'approved_for_publication');
 UPDATE private.fan_group_scoped_video_release SET playback_accepted=false;
 BEGIN PERFORM private.fan_group_scoped_publish_text('women',club,g,q); RAISE EXCEPTION 'Held video published'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE private.fan_group_scoped_video_release SET playback_accepted=true;
 PERFORM private.fan_group_scoped_publish_text('women',club,g,q);
 PERFORM set_config('fixture.actor',co::text,true);
 IF public.fan_group_scoped_video_read_proof('women',club,g,q,'member')->>'mediaId'<>m::text THEN RAISE EXCEPTION 'Published video missing'; END IF;
 PERFORM set_config('fixture.session','no',true);
 BEGIN PERFORM public.fan_group_scoped_video_read_proof('women',club,g,q,'member'); RAISE EXCEPTION 'Revoked viewer read video'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.session','yes',true);
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name)
 WHERE has_table_privilege(x.name,'private.fan_group_scoped_video_release','UPDATE')
 OR has_function_privilege(x.name,'public.fan_group_scoped_video_read_proof(text,uuid,uuid,uuid,text)','EXECUTE'))
 THEN RAISE EXCEPTION 'Video release ACL leak'; END IF;
 DELETE FROM private.fan_group_scoped_submissions WHERE id=q;
 IF NOT EXISTS(SELECT FROM private.fan_group_scoped_video_attempts WHERE media_id=m AND state='human_review' AND upload_id='upload_001' AND asset_id='asset_001') OR NOT EXISTS(SELECT FROM private.fan_group_scoped_media_cleanup WHERE media_id=m) THEN RAISE EXCEPTION 'Video cleanup inventory lost'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name) WHERE has_table_privilege(x.name,'private.fan_group_scoped_video_attempts','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(x.name,'public.fan_group_scoped_submit_video(text,uuid,uuid,uuid,text,bigint,text)','EXECUTE') OR has_function_privilege(x.name,'public.fan_group_scoped_video_advance(uuid,uuid,uuid,uuid,text,text,text,text,text)','EXECUTE')) THEN RAISE EXCEPTION 'Video ACL leak'; END IF;
 RAISE NOTICE 'Atomic video reservation, exact digest, one-shot transitions, review fence and cleanup inventory passed';
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) x(name)
 WHERE has_function_privilege(x.name,'public.fan_group_scoped_media_cleanup_work(uuid)','EXECUTE')
 OR has_function_privilege(x.name,'public.fan_group_scoped_media_cleanup_confirm(uuid,jsonb)','EXECUTE'))
 THEN RAISE EXCEPTION 'Media cleanup ACL leak'; END IF;
 PERFORM set_config('fixture.role','service_role',true);
 IF public.fan_group_scoped_media_cleanup_work(m) IS NOT NULL THEN RAISE EXCEPTION 'Cleanup raced a recent ticket'; END IF;
 UPDATE private.fan_group_scoped_media_cleanup SET queued_at=clock_timestamp()-interval '4 hours' WHERE media_id=m;
 IF public.fan_group_scoped_media_cleanup_work(m) IS NOT NULL THEN RAISE EXCEPTION 'Unexpired source ticket not fenced'; END IF;
 UPDATE private.fan_group_scoped_video_attempts SET source_ticket_started_at=clock_timestamp()-interval '4 hours' WHERE media_id=m;
 proof:=public.fan_group_scoped_media_cleanup_work(m);
 IF proof->>'mediaId' IS DISTINCT FROM m::text OR proof->>'uploadId' IS DISTINCT FROM 'upload_001' OR proof->>'assetId' IS DISTINCT FROM 'asset_001' THEN RAISE EXCEPTION 'Cleanup proof mismatch'; END IF;
 PERFORM set_config('fixture.role','authenticated',true);
 IF public.fan_group_scoped_media_cleanup_work(m) IS NOT NULL OR public.fan_group_scoped_media_cleanup_confirm(m,proof) THEN RAISE EXCEPTION 'Member received or used cleanup proof'; END IF;
 PERFORM set_config('fixture.role','service_role',true);
 IF public.fan_group_scoped_media_cleanup_confirm(m,proof||'{"assetId":"asset_002"}'::jsonb)
 THEN RAISE EXCEPTION 'Cleanup confirmed stale proof'; END IF;
 IF public.fan_group_scoped_media_cleanup_confirm(m,proof) IS NOT TRUE THEN RAISE EXCEPTION 'Cleanup receipt rejected'; END IF;
 IF EXISTS(SELECT FROM private.fan_group_scoped_video_attempts WHERE media_id=m)
 OR public.fan_group_scoped_media_cleanup_work(m) IS NOT NULL THEN RAISE EXCEPTION 'Cleanup receipt did not consume the exact inventory'; END IF;
 RAISE NOTICE 'Media cleanup hold, service proof, exact confirmation and locator erasure passed';
END $video_attempt$;
ROLLBACK TO SAVEPOINT video_attempt_fixture;
RELEASE SAVEPOINT video_attempt_fixture;
DO $media$ DECLARE g uuid; rel text; BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id='99999999-9999-4999-8999-999999999999';
 IF NOT EXISTS(SELECT FROM private.fan_group_scoped_media_plan WHERE group_id=g AND disposition='verify_object' AND proposed_path='women/'||g||'/55555555-5555-4555-8555-555555555555/10000000-0000-4000-8000-000000000003.png')
 OR (SELECT count(*) FROM private.fan_group_scoped_media_plan)<>1
 OR (SELECT count(*) FROM private.fan_group_media_migration_coverage WHERE disposition='held_group')<>1
 OR (SELECT count(*) FROM private.fan_group_scoped_notification_plan)<>1
 OR NOT EXISTS(SELECT FROM private.fan_group_scoped_notification_plan WHERE group_id=g AND legacy_id='60000000-0000-4000-8000-000000000002')
 OR (SELECT count(*) FROM private.fan_group_notification_migration_coverage WHERE disposition='held_group')<>1
 THEN RAISE EXCEPTION 'Media/notification scope isolation failed'; END IF;
 FOREACH rel IN ARRAY ARRAY['fan_group_scoped_media_plan','fan_group_scoped_notification_plan','fan_group_media_migration_coverage','fan_group_notification_migration_coverage'] LOOP
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(name) WHERE has_table_privilege(r.name,'private.'||rel,'SELECT,INSERT,UPDATE,DELETE')) THEN RAISE EXCEPTION 'Media/notification ACL leak'; END IF;
 END LOOP;
 RAISE NOTICE 'Scoped media path, ambiguous media hold and historical notification mapping passed';
END $media$;
DO $content$ DECLARE g uuid; rel text; BEGIN
 SELECT id INTO STRICT g FROM private.fan_group_scoped_identity WHERE women_team_id='99999999-9999-4999-8999-999999999999';
 IF (SELECT count(*) FROM private.fan_group_scoped_post_map WHERE group_id=g)<>1
 OR (SELECT count(*) FROM private.fan_group_scoped_comment_map WHERE group_id=g)<>1
 OR (SELECT count(*) FROM private.fan_group_scoped_report_map WHERE group_id=g)<>1
 OR (SELECT count(*) FROM private.fan_group_scoped_request_map WHERE group_id=g)<>1
 OR (SELECT count(*) FROM private.fan_group_scoped_moderator_review WHERE group_id=g)<>1
 OR (SELECT count(*) FROM private.fan_group_content_migration_coverage WHERE disposition='held_scope_mismatch')<>1
 OR (SELECT count(*) FROM private.fan_group_content_migration_coverage WHERE disposition='held_group')<>6
 OR (SELECT count(*) FROM private.fan_group_content_migration_coverage WHERE disposition='review_appointment')<>1
 OR EXISTS(SELECT FROM private.fan_group_content_migration_coverage WHERE group_id IS NOT NULL AND group_id<>g)
 THEN RAISE EXCEPTION 'Content mapping isolation failed'; END IF;
 FOREACH rel IN ARRAY ARRAY['fan_group_scoped_post_map','fan_group_scoped_comment_map','fan_group_scoped_report_map','fan_group_scoped_request_map','fan_group_scoped_moderator_review','fan_group_content_migration_coverage'] LOOP
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(name) WHERE has_table_privilege(r.name,'private.'||rel,'SELECT,INSERT,UPDATE,DELETE')) THEN RAISE EXCEPTION 'Mapping ACL leak'; END IF;
 END LOOP;
 RAISE NOTICE 'Content identity coverage, mismatched report hold and moderator review mapping passed';
END $content$;
DO $tests$
DECLARE club uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; mirror uuid:='99999999-9999-4999-8999-999999999999'; fan uuid:='44444444-4444-4444-8444-444444444444'; fan2 uuid:='55555555-5555-4555-8555-555555555555'; men_owner uuid:='11111111-1111-4111-8111-111111111111'; women_owner uuid:='22222222-2222-4222-8222-222222222222'; gm uuid; gw uuid; gx uuid;
BEGIN
 SELECT id INTO STRICT gm FROM private.fan_group_scoped_identity WHERE men_team_id=club AND migration_state='review_required';
 SELECT id INTO STRICT gw FROM private.fan_group_scoped_identity WHERE women_team_id=club AND migration_state='review_required';
 SELECT id INTO STRICT gx FROM private.fan_group_scoped_identity WHERE women_team_id=mirror AND migration_state='mapped' AND legacy_team_id=mirror;
 IF gm=gw OR gm=gx OR gw=gx
 OR NOT EXISTS(SELECT FROM private.fan_group_legacy_review WHERE legacy_team_id=club)
 OR EXISTS(SELECT FROM private.fan_group_scoped_members WHERE group_id IN (gm,gw))
 OR NOT EXISTS(SELECT FROM private.fan_group_scoped_members WHERE group_id=gx AND user_id=fan2 AND joined_at='2026-12-02T10:00:00Z')
 THEN RAISE EXCEPTION 'Legacy mapping or collision isolation failed'; END IF;
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM set_config('fixture.session','yes',true);
 PERFORM set_config('fixture.mfa','yes',true);
 BEGIN PERFORM private.fan_group_scoped_membership('women',club,'join'); RAISE EXCEPTION 'Held collision joined'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM private.fan_group_scoped_membership('men',club,'join'); RAISE EXCEPTION 'Held legacy group joined'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM private.fan_group_scoped_membership('men',mirror,'join'); RAISE EXCEPTION 'Mirror treated as men'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 -- Only simulate a future independently reviewed resolution. Never copy
 -- ambiguous legacy members or classify a real group in this fixture.
 UPDATE private.fan_group_scoped_identity SET migration_state='new' WHERE id IN (gm,gw);
 IF (private.fan_group_scoped_membership('women',club,'join')->>'groupId')::uuid<>gw THEN RAISE EXCEPTION 'Wrong group receipt'; END IF;
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 IF EXISTS(SELECT FROM private.fan_group_scoped_members WHERE group_id=gm AND user_id=fan)
 OR (SELECT count(*) FROM private.fan_group_scoped_members WHERE group_id=gw AND user_id=fan)<>1 THEN RAISE EXCEPTION 'Membership leaked or duplicated'; END IF;
 PERFORM private.fan_group_scoped_membership('men',club,'join');
 IF (public.fan_group_scoped_self_summary('women',club)->>'groupId')::uuid IS DISTINCT FROM gw OR (public.fan_group_scoped_self_summary('women',club)->>'member')::boolean IS NOT TRUE THEN RAISE EXCEPTION 'Scoped summary mismatch'; END IF;
 BEGIN PERFORM public.fan_group_scoped_self_mutate('women',club,gm,'leave'); RAISE EXCEPTION 'Wrong group mutation'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (public.fan_group_scoped_self_mutate('women',club,gw,'leave')->>'member')::boolean IS NOT FALSE THEN RAISE EXCEPTION 'Scoped leave receipt mismatch'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(name) WHERE has_function_privilege(r.name,'public.fan_group_scoped_self_summary(text,uuid)','EXECUTE') OR has_function_privilege(r.name,'public.fan_group_scoped_self_mutate(text,uuid,uuid,text)','EXECUTE') OR has_function_privilege(r.name,'private.fan_group_scoped_self_summary(text,uuid)','EXECUTE') OR has_function_privilege(r.name,'private.fan_group_scoped_self_mutate(text,uuid,uuid,text)','EXECUTE')) THEN RAISE EXCEPTION 'Scoped client RPC ACL leak'; END IF;
 IF NOT EXISTS(SELECT FROM private.fan_group_scoped_members WHERE group_id=gm AND user_id=fan)
 OR EXISTS(SELECT FROM private.fan_group_scoped_members WHERE group_id=gw AND user_id=fan) THEN RAISE EXCEPTION 'Leave crossed directory'; END IF;
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 BEGIN PERFORM private.fan_group_scoped_membership('women',club,'join',fan2); RAISE EXCEPTION 'Supplied join actor accepted'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM private.fan_group_scoped_membership('women',club,'remove_member',fan2); RAISE EXCEPTION 'Fan moderated'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',men_owner::text,true);
 BEGIN PERFORM private.fan_group_scoped_membership('women',club,'remove_member',fan); RAISE EXCEPTION 'Cross-directory owner removed member'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',women_owner::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'remove_member',fan);
 IF NOT EXISTS(SELECT FROM private.fan_group_scoped_members WHERE group_id=gm AND user_id=fan)
 OR EXISTS(SELECT FROM private.fan_group_scoped_members WHERE group_id=gw AND user_id=fan) THEN RAISE EXCEPTION 'Removal crossed scope'; END IF;
 -- Exercise fresh owner appointments, cross-directory denial, peer protection,
 -- scoped removal, leave cascade and claim withdrawal/reapproval.
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 PERFORM set_config('fixture.actor',fan2::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 PERFORM set_config('fixture.actor',men_owner::text,true);
 BEGIN PERFORM private.fan_group_scoped_membership('women',club,'appoint_co_moderator',fan); RAISE EXCEPTION 'Cross-directory appointment'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',women_owner::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'appoint_co_moderator',fan);
 PERFORM private.fan_group_scoped_membership('women',club,'appoint_co_moderator',fan);
 PERFORM private.fan_group_scoped_membership('women',club,'appoint_co_moderator',fan2);
 PERFORM set_config('fixture.actor',fan::text,true);
 BEGIN PERFORM private.fan_group_scoped_membership('women',club,'remove_member',fan2); RAISE EXCEPTION 'Peer removal allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM private.fan_group_scoped_membership('women',club,'remove_co_moderator',fan2); RAISE EXCEPTION 'Co-moderator revoked peer'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.actor',women_owner::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'remove_co_moderator',fan2);
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'remove_member',fan2);
 IF EXISTS(SELECT FROM private.fan_group_scoped_members WHERE group_id=gw AND user_id=fan2) OR NOT EXISTS(SELECT FROM private.fan_group_scoped_members WHERE group_id=gx AND user_id=fan2) THEN RAISE EXCEPTION 'Co-moderator removal crossed group'; END IF;
 PERFORM private.fan_group_scoped_membership('women',club,'leave');
 IF EXISTS(SELECT FROM private.fan_group_scoped_co_moderators WHERE group_id=gw AND user_id=fan) THEN RAISE EXCEPTION 'Appointment survived leave'; END IF;
 PERFORM private.fan_group_scoped_membership('women',club,'join');
 PERFORM set_config('fixture.actor',women_owner::text,true);
 PERFORM private.fan_group_scoped_membership('women',club,'appoint_co_moderator',fan);
 UPDATE public.profile_claim_requests SET status='rejected' WHERE team_directory='women' AND entity_id=club;
 UPDATE public.profile_claim_requests SET status='approved' WHERE team_directory='women' AND entity_id=club;
 IF EXISTS(SELECT FROM private.fan_group_scoped_co_moderators WHERE group_id=gw AND user_id=fan) THEN RAISE EXCEPTION 'Appointment survived withdrawal'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(name) WHERE has_table_privilege(r.name,'private.fan_group_scoped_co_moderators','SELECT,INSERT,UPDATE,DELETE') OR has_function_privilege(r.name,'private.fan_group_scoped_claim_departed()','EXECUTE')) THEN RAISE EXCEPTION 'Co-moderator ACL leak'; END IF;
 PERFORM set_config('fixture.actor',fan::text,true);
 PERFORM set_config('fixture.mfa','no',true);
 BEGIN PERFORM private.fan_group_scoped_membership('women',club,'join'); RAISE EXCEPTION 'MFA bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.session','no',true);
 BEGIN PERFORM private.fan_group_scoped_membership('women',club,'join'); RAISE EXCEPTION 'Inactive session bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('fixture.session','yes',true);
 INSERT INTO public.account_deletion_requests VALUES(fan,'pending');
 BEGIN PERFORM private.fan_group_scoped_membership('women',club,'join'); RAISE EXCEPTION 'Deletion bypass'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 IF (SELECT count(*) FROM public.team_fan_group_members)<>2 THEN RAISE EXCEPTION 'Legacy rows changed'; END IF;
 IF EXISTS(SELECT FROM (VALUES('anon'),('authenticated'),('service_role')) r(name)
 WHERE has_function_privilege(r.name,'private.fan_group_scoped_membership(text,uuid,text,uuid)','EXECUTE')
 OR has_table_privilege(r.name,'private.fan_group_scoped_identity','SELECT,INSERT,UPDATE,DELETE')
 OR has_table_privilege(r.name,'private.fan_group_legacy_review','SELECT,INSERT,UPDATE,DELETE')
 OR has_table_privilege(r.name,'private.fan_group_scoped_members','SELECT,INSERT,UPDATE,DELETE')) THEN RAISE EXCEPTION 'Group candidate ACL leak'; END IF;
 RAISE NOTICE 'Scoped identity, mapped membership, collision hold, join/leave/remove, actor, session, MFA, deletion and ACL fixture checks passed';
END $tests$;
ROLLBACK;
DO $$ BEGIN
 IF to_regclass('private.fan_group_scoped_identity') IS NOT NULL OR to_regclass('private.fan_group_legacy_review') IS NOT NULL OR to_regclass('private.fan_group_scoped_members') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_membership(text,uuid,text,uuid)') IS NOT NULL OR (SELECT count(*) FROM public.team_fan_group_members)<>2 THEN RAISE EXCEPTION 'Group candidate rollback leaked'; END IF;
END $$;
DO $$ BEGIN IF to_regclass('private.fan_group_content_migration_coverage') IS NOT NULL OR to_regclass('private.fan_group_scoped_post_map') IS NOT NULL OR to_regclass('private.fan_group_scoped_comment_map') IS NOT NULL OR to_regclass('private.fan_group_scoped_report_map') IS NOT NULL OR to_regclass('private.fan_group_scoped_request_map') IS NOT NULL OR to_regclass('private.fan_group_scoped_moderator_review') IS NOT NULL OR (SELECT count(*) FROM public.team_fan_group_comments)<>2 OR (SELECT count(*) FROM public.team_fan_group_reports)<>3 OR (SELECT count(*) FROM public.team_fan_group_join_requests)<>2 OR (SELECT count(*) FROM public.team_fan_group_moderators)<>2 THEN RAISE EXCEPTION 'Content mapping rollback leaked'; END IF; END $$;
DO $$ BEGIN IF to_regclass('private.fan_group_scoped_co_moderators') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_claim_departed()') IS NOT NULL OR EXISTS(SELECT FROM pg_trigger WHERE tgname='fan_group_scoped_claim_departed' AND tgrelid='public.profile_claim_requests'::regclass) THEN RAISE EXCEPTION 'Co-moderator rollback leaked'; END IF; END $$;
DO $$ BEGIN IF to_regclass('private.fan_group_scoped_media_plan') IS NOT NULL OR to_regclass('private.fan_group_scoped_notification_plan') IS NOT NULL OR to_regclass('private.fan_group_media_migration_coverage') IS NOT NULL OR to_regclass('private.fan_group_notification_migration_coverage') IS NOT NULL OR (SELECT count(*) FROM public.notifications)<>3 THEN RAISE EXCEPTION 'Media/notification rollback leaked'; END IF; END $$;
DO $$ BEGIN IF to_regprocedure('public.fan_group_scoped_self_summary(text,uuid)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_self_mutate(text,uuid,uuid,text)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_self_summary(text,uuid)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_self_mutate(text,uuid,uuid,text)') IS NOT NULL THEN RAISE EXCEPTION 'Client RPC rollback leaked'; END IF; END $$;
DO $$ BEGIN IF to_regprocedure('private.fan_group_scoped_history_group(text,uuid,uuid)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_history_posts(text,uuid,uuid,integer,timestamptz,uuid)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_history_comments(text,uuid,uuid,uuid,integer,timestamptz,uuid)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_history_posts(text,uuid,uuid,integer,timestamptz,uuid)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_history_comments(text,uuid,uuid,uuid,integer,timestamptz,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'History rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regclass('private.fan_group_scoped_submissions') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_submit_text(text,uuid,uuid,text,uuid,uuid,text)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_submit_text(text,uuid,uuid,text,uuid,uuid,text)') IS NOT NULL THEN RAISE EXCEPTION 'Submission rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regclass('private.fan_group_scoped_submission_decisions') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_review_actor(text,uuid,uuid)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_review_queue(text,uuid,uuid,integer)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_review_queue(text,uuid,uuid,integer)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_review_decide(text,uuid,uuid,uuid,text)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_review_decide(text,uuid,uuid,uuid,text)') IS NOT NULL THEN RAISE EXCEPTION 'Moderation rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regprocedure('public.fan_group_scoped_review_queue_for_club(text,uuid,integer)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_review_queue_for_club(text,uuid,integer)') IS NOT NULL THEN RAISE EXCEPTION 'Club queue rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regprocedure('public.fan_group_scoped_publication_queue_for_club(text,uuid,integer)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_publish_text(text,uuid,uuid,uuid)') IS NOT NULL OR to_regclass('private.fan_group_scoped_publications') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_publish_text(text,uuid,uuid,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Publication rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regclass('private.fan_group_scoped_read_posts') IS NOT NULL OR to_regclass('private.fan_group_scoped_read_comments') IS NOT NULL THEN RAISE EXCEPTION 'Published history rollback leaked'; END IF; END $$;
DO $$ BEGIN IF to_regprocedure('private.fan_group_scoped_comment_parent(uuid,uuid,uuid,boolean)') IS NOT NULL THEN RAISE EXCEPTION 'Parent helper rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regclass('private.fan_group_scoped_post_reports') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_report_post(text,uuid,uuid,uuid,text)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_report_post(text,uuid,uuid,uuid,text)') IS NOT NULL THEN RAISE EXCEPTION 'Post report rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regclass('private.fan_group_scoped_comment_reports') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_report_comment(text,uuid,uuid,uuid,uuid,text)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_report_comment(text,uuid,uuid,uuid,uuid,text)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_report_count(uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Comment report rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regclass('private.fan_group_scoped_report_decisions') IS NOT NULL OR to_regclass('private.fan_group_scoped_reviewable_reports') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_report_reviewer(text,uuid,uuid)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_report_queue(text,uuid,uuid,integer)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_report_queue(text,uuid,uuid,integer)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_report_decide(text,uuid,uuid,text,uuid,text)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_report_decide(text,uuid,uuid,text,uuid,text)') IS NOT NULL THEN RAISE EXCEPTION 'Report review rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regclass('private.fan_group_scoped_removals') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_remove_reported(text,uuid,uuid,text,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Removal rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regprocedure('public.fan_group_scoped_report_queue_for_club(text,uuid,text,integer)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_remove_reported(text,uuid,uuid,text,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Report client rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regclass('private.fan_group_scoped_reply_intents') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_record_reply_intent()') IS NOT NULL THEN RAISE EXCEPTION 'Reply intent rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regclass('private.fan_group_scoped_media_reservations') IS NOT NULL OR to_regclass('private.fan_group_scoped_media_cleanup') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_reserve_media(text,uuid,uuid,uuid,text,bigint)') IS NOT NULL THEN RAISE EXCEPTION 'Media reservation rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regclass('private.fan_group_scoped_inbox_reads') IS NOT NULL OR to_regclass('private.fan_group_scoped_inbox_events') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_inbox(text,uuid,uuid,integer)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_mark_inbox_read(text,uuid,uuid,uuid,text)') IS NOT NULL THEN RAISE EXCEPTION 'Inbox rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regclass('private.fan_group_scoped_photo_attempts') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_photo_worker(uuid,uuid,uuid,uuid,text,text)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_submit_photo(text,uuid,uuid,uuid,text,text,bigint,text)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_assert_photo_upload(text,uuid,uuid,uuid,uuid,text,text)') IS NOT NULL THEN RAISE EXCEPTION 'Photo attempt rollback leaked'; END IF; END $$;
DO $$ BEGIN IF to_regclass('private.fan_group_scoped_pins') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_clear_removed_pin()') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_set_pin(text,uuid,uuid,uuid,text)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_get_pin(text,uuid,uuid)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_set_pin(text,uuid,uuid,uuid,text)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_get_pin(text,uuid,uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Pin rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regclass('private.fan_group_scoped_verified_photos') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_photo_read_proof(text,uuid,uuid,uuid,text)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_photo_review_guard()') IS NOT NULL THEN RAISE EXCEPTION 'Photo read rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regprocedure('public.fan_group_scoped_pin_queue(text,uuid,timestamptz,uuid)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_change_pin(text,uuid,uuid,uuid,text,timestamptz)') IS NOT NULL THEN RAISE EXCEPTION 'Pin management rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regclass('private.fan_group_scoped_video_release') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_video_read_proof(text,uuid,uuid,uuid,text)') IS NOT NULL OR to_regclass('private.fan_group_scoped_video_attempts') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_submit_video(text,uuid,uuid,uuid,text,bigint,text)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_video_advance(uuid,uuid,uuid,uuid,text,text,text,text,text)') IS NOT NULL OR to_regprocedure('private.fan_group_scoped_video_review_guard()') IS NOT NULL THEN RAISE EXCEPTION 'Video rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regprocedure('public.fan_group_scoped_video_work(uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Video worker lease rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regprocedure('public.fan_group_scoped_video_source_proof(text,uuid,uuid,uuid,uuid,text,text)') IS NOT NULL OR to_regprocedure('public.fan_group_scoped_video_source_ticket(uuid,uuid,uuid,uuid,text,text)') IS NOT NULL THEN RAISE EXCEPTION 'Video source ticket rollback leaked'; END IF; END $$;

DO $$ BEGIN IF to_regprocedure('public.fan_group_scoped_video_source_ready(uuid)') IS NOT NULL THEN RAISE EXCEPTION 'Source readiness rollback leaked'; END IF; END $$;
DO $$ BEGIN IF to_regprocedure('public.fan_group_scoped_media_cleanup_work(uuid)') IS NOT NULL
 OR to_regprocedure('public.fan_group_scoped_media_cleanup_confirm(uuid,jsonb)') IS NOT NULL
 OR to_regprocedure('private.fan_group_scoped_terminal_media_enqueue()') IS NOT NULL THEN RAISE EXCEPTION 'Media cleanup rollback leaked'; END IF; END $$;
