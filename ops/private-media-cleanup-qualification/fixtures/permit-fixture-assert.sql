INSERT INTO hc_private_media_qualification.permit
 (permit_id,project_ref,run_id,revision,operator_id,session_id,synthetic_owner_id,fence,issued_at,expires_at)
 VALUES ('11111111-1111-4111-8111-111111111111','oibsppyngtbfaitlxlvl',
 '22222222-2222-4222-8222-222222222222',repeat('a',40),
 '33333333-3333-4333-8333-333333333333','44444444-4444-4444-8444-444444444444',
 '55555555-5555-4555-8555-555555555555','66666666-6666-4666-8666-666666666666',
 clock_timestamp()-interval '1 minute',clock_timestamp()+interval '5 minutes');
SELECT set_config('request.jwt.claims', jsonb_build_object(
 'sub','33333333-3333-4333-8333-333333333333','session_id','44444444-4444-4444-8444-444444444444',
 'role','authenticated','aal','aal2','admin',true,'owner',true,'active',true,
 'amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',floor(extract(epoch FROM clock_timestamp()))::bigint)))::text,true);
SET LOCAL ROLE authenticated;
DO $test$ DECLARE result jsonb; good text; BEGIN
 good := current_setting('request.jwt.claims');
 PERFORM set_config('request.jwt.claims', (good::jsonb || '{"aal":"aal1"}'::jsonb)::text,true);
 BEGIN
   PERFORM public.claim_private_media_cleanup_qualification('11111111-1111-4111-8111-111111111111');
   RAISE EXCEPTION 'AAL1 unexpectedly accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claims', (good::jsonb || '{"session_id":"77777777-7777-4777-8777-777777777777"}'::jsonb)::text,true);
 BEGIN
   PERFORM public.claim_private_media_cleanup_qualification('11111111-1111-4111-8111-111111111111');
   RAISE EXCEPTION 'Wrong session unexpectedly accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claims',good,true);
 result := public.claim_private_media_cleanup_qualification('11111111-1111-4111-8111-111111111111');
 IF result->>'state' IS DISTINCT FROM 'claimed' THEN RAISE EXCEPTION 'Claim failed'; END IF;
 BEGIN
   PERFORM public.claim_private_media_cleanup_qualification('11111111-1111-4111-8111-111111111111');
   RAISE EXCEPTION 'Replay unexpectedly accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
   PERFORM 1 FROM hc_private_media_qualification.permit;
   RAISE EXCEPTION 'Private ledger unexpectedly accessible';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
RESET ROLE;
