-- Run only against a blank disposable PostgreSQL database after the candidate.
SET ROLE authenticated;
SELECT set_config('fx.actor','11111111-1111-4111-8111-111111111111',false);
DO $$
DECLARE claim uuid; row_count integer;
BEGIN
 claim:=public.submit_player_achievement('award','Finals MVP','Fixture League',DATE '2026-06-01','https://league.example/award');
 IF claim IS NULL THEN RAISE EXCEPTION 'No exact receipt'; END IF;
 PERFORM set_config('fx.claim',claim::text,false);
 IF NOT EXISTS(SELECT FROM public.list_my_player_achievements() WHERE id=claim AND status='pending') THEN RAISE EXCEPTION 'Private pending request absent'; END IF;
 IF EXISTS(SELECT FROM public.read_published_player_achievements(auth.uid())) THEN RAISE EXCEPTION 'Unreviewed public result'; END IF;
 BEGIN
   PERFORM public.moderate_player_achievement(claim,true,'Unauthorized');
   RAISE EXCEPTION 'Self approval succeeded';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
 BEGIN
   PERFORM public.submit_player_achievement('award','Finals MVP','Fixture League',DATE '2026-06-01','https://league.example/award');
   RAISE EXCEPTION 'Duplicate accepted';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 IF has_schema_privilege('authenticated','hoopcheck_achievement_private','USAGE') THEN RAISE EXCEPTION 'Private schema reachable'; END IF;
END $$;
SELECT set_config('fx.actor','22222222-2222-4222-8222-222222222222',false);
DO $$
DECLARE claim uuid:=current_setting('fx.claim')::uuid;
BEGIN
 IF EXISTS(SELECT FROM public.list_my_player_achievements()) THEN RAISE EXCEPTION 'Other user evidence leaked'; END IF;
 IF NOT EXISTS(SELECT FROM public.list_player_achievement_review_queue() WHERE id=claim AND evidence_url='https://league.example/award') THEN RAISE EXCEPTION 'Reviewer cannot read exact evidence'; END IF;
 IF NOT public.moderate_player_achievement(claim,true,'Verified against authoritative league announcement') THEN RAISE EXCEPTION 'Authorized review failed'; END IF;
 IF public.moderate_player_achievement(claim,false,'Cannot change completed decision') THEN RAISE EXCEPTION 'Completed decision edited'; END IF;
END $$;
SELECT set_config('fx.actor','33333333-3333-4333-8333-333333333333',false);
DO $$
BEGIN
 IF NOT EXISTS(SELECT FROM public.read_published_player_achievements('11111111-1111-4111-8111-111111111111') WHERE id=current_setting('fx.claim')::uuid)
 THEN RAISE EXCEPTION 'Approved public projection absent'; END IF;
 IF EXISTS(SELECT FROM public.list_player_achievement_review_queue()) OR public.withdraw_my_player_achievement(current_setting('fx.claim')::uuid)
 THEN RAISE EXCEPTION 'Other viewer can access private evidence or mutate'; END IF;
END $$;
RESET ROLE;
INSERT INTO public.user_blocks VALUES('11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333');
SET ROLE authenticated;
DO $$
BEGIN
 IF EXISTS(SELECT FROM public.read_published_player_achievements('11111111-1111-4111-8111-111111111111'))
 THEN RAISE EXCEPTION 'Reverse blocked viewer can see projection'; END IF;
END $$;
SELECT set_config('fx.actor','11111111-1111-4111-8111-111111111111',false);
SELECT set_config('fx.active','no',false);
DO $$
BEGIN
 IF EXISTS(SELECT FROM public.list_my_player_achievements()) OR public.withdraw_my_player_achievement(current_setting('fx.claim')::uuid)
 THEN RAISE EXCEPTION 'Revoked session retained access'; END IF;
END $$;
SELECT set_config('fx.active','yes',false);
DO $$
BEGIN
 IF NOT public.withdraw_my_player_achievement(current_setting('fx.claim')::uuid) OR public.withdraw_my_player_achievement(current_setting('fx.claim')::uuid)
 THEN RAISE EXCEPTION 'Withdrawal contract failed'; END IF;
 IF EXISTS(SELECT FROM public.read_published_player_achievements(auth.uid())) THEN RAISE EXCEPTION 'Withdrawal did not clear projection'; END IF;
END $$;
RESET ROLE;
DELETE FROM auth.users WHERE id='11111111-1111-4111-8111-111111111111';
DO $$
BEGIN
 IF EXISTS(SELECT FROM hoopcheck_achievement_private.claims) THEN RAISE EXCEPTION 'Achievement persists after auth-user erase'; END IF;
END $$;
