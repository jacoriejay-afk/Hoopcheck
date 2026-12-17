\ir ../migrations/20261217040801_hoopgroups_author_withdrawal.sql
BEGIN;
SET fixture.active='yes'; SET fixture.mfa='yes';
SET request.jwt.claim.sub='10000000-0000-4000-8000-000000000001';
INSERT INTO public.hoop_group_posts(id,channel_id,author_id,body,moderation_status) VALUES
('40000000-0000-4000-8000-000000000101','30000000-0000-4000-8000-000000000001',auth.uid(),'test pending','pending'),
('40000000-0000-4000-8000-000000000102','30000000-0000-4000-8000-000000000001',auth.uid(),'test rejected','rejected'),
('40000000-0000-4000-8000-000000000103','30000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000002','different author','approved');
SET ROLE authenticated;
DO $$
DECLARE community constant uuid:='20000000-0000-4000-8000-000000000002';
 topic constant uuid:='30000000-0000-4000-8000-000000000001';
 pending constant uuid:='40000000-0000-4000-8000-000000000101';
 approved constant uuid:='40000000-0000-4000-8000-000000000001';
 rejected constant uuid:='40000000-0000-4000-8000-000000000102';
 stranger constant uuid:='40000000-0000-4000-8000-000000000103';
BEGIN
 IF public.withdraw_own_hoop_group_post(community,topic,stranger) IS NOT NULL THEN RAISE EXCEPTION 'other author affected'; END IF;
 IF public.withdraw_own_hoop_group_post(community,topic,rejected) IS NOT NULL THEN RAISE EXCEPTION 'rejected status changed'; END IF;
 IF public.withdraw_own_hoop_group_post('20000000-0000-4000-8000-000000000001',topic,pending) IS NOT NULL THEN RAISE EXCEPTION 'wrong space accepted'; END IF;
 PERFORM set_config('fixture.mfa','no',true);
 IF public.withdraw_own_hoop_group_post(community,topic,pending) IS NOT NULL THEN RAISE EXCEPTION 'MFA bypass'; END IF;
 PERFORM set_config('fixture.mfa','yes',true);
 PERFORM set_config('fixture.active','no',true);
 IF public.withdraw_own_hoop_group_post(community,topic,pending) IS NOT NULL THEN RAISE EXCEPTION 'inactive session accepted'; END IF;
 PERFORM set_config('fixture.active','yes',true);
 IF public.withdraw_own_hoop_group_post(community,topic,pending) IS DISTINCT FROM pending THEN RAISE EXCEPTION 'pending withdrawal failed'; END IF;
 IF public.withdraw_own_hoop_group_post(community,topic,pending) IS NOT NULL THEN RAISE EXCEPTION 'terminal state changed'; END IF;
 IF public.withdraw_own_hoop_group_post(community,topic,approved) IS DISTINCT FROM approved THEN RAISE EXCEPTION 'published withdrawal failed'; END IF;
 PERFORM set_config('request.jwt.claim.sub','10000000-0000-4000-8000-000000000002',true);
 IF public.withdraw_own_hoop_group_post(community,topic,stranger) IS NOT NULL THEN RAISE EXCEPTION 'banned author withdrawal allowed'; END IF;
END $$;
RESET ROLE;
DO $$ BEGIN
 IF (SELECT count(*) FROM public.hoop_group_moderation_events)<>1 THEN RAISE EXCEPTION 'staff audit changed'; END IF;
 IF (SELECT count(*) FROM public.hoop_group_posts WHERE moderation_status='removed')<>2 THEN RAISE EXCEPTION 'wrong transition count'; END IF;
END $$;
ROLLBACK;
SELECT 'PASS: owner withdrawal is scope-, author-, status-, and session-bound' AS result;

\ir ../candidates/hoopgroups_author_withdrawal_rollback_review_only.sql
DO $$ BEGIN
 IF has_function_privilege('authenticated','public.withdraw_own_hoop_group_post(uuid,uuid,uuid)','EXECUTE')
 OR has_function_privilege('anon','public.withdraw_own_hoop_group_post(uuid,uuid,uuid)','EXECUTE')
 OR has_function_privilege('service_role','public.withdraw_own_hoop_group_post(uuid,uuid,uuid)','EXECUTE')
 THEN RAISE EXCEPTION 'withdrawal rollback left a caller execution grant'; END IF;
 IF (SELECT count(*) FROM public.hoop_group_moderation_events)<>1 THEN RAISE EXCEPTION 'rollback altered staff audit'; END IF;
END $$;
SELECT 'PASS: withdrawal access rollback preserves staff audit and source rows' AS result;
