-- Review-only actual-schema test body. Requires fresh offline restore, reviewed
-- prerequisite staging, no existing auth users, and an enclosing rollback.
INSERT INTO auth.users(id,email,encrypted_password,email_confirmed_at,aud,role,created_at,updated_at,raw_app_meta_data,raw_user_meta_data)
VALUES
 ('a1111111-1111-4111-8111-111111111111','group-accept-a@example.invalid','fixture',now(),'authenticated','authenticated',now(),now(),'{"provider":"email"}','{"account_type":"player","gender":"male","birthdate":"1990-01-01","username":"group_accept_a","position":"PG","years_pro":"5","professional_experience":"true","agreed_to_terms":"true","terms_accepted_at":"2026-11-28T00:00:00Z","terms_version":"1","full_name":"Group Acceptance A"}'),
 ('b2222222-2222-4222-8222-222222222222','group-accept-b@example.invalid','fixture',now(),'authenticated','authenticated',now(),now(),'{"provider":"email"}','{"account_type":"player","gender":"male","birthdate":"1990-01-01","username":"group_accept_b","position":"PG","years_pro":"5","professional_experience":"true","agreed_to_terms":"true","terms_accepted_at":"2026-11-28T00:00:00Z","terms_version":"1","full_name":"Group Acceptance B"}');
INSERT INTO auth.sessions(id,user_id,created_at,updated_at,aal)
VALUES ('a3333333-3333-4333-8333-333333333333','a1111111-1111-4111-8111-111111111111',now(),now(),'aal1'),
 ('b4444444-4444-4444-8444-444444444444','b2222222-2222-4222-8222-222222222222',now(),now(),'aal1');

SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated","aal":"aal1","session_id":"a3333333-3333-4333-8333-333333333333","is_anonymous":false}',true);
SELECT set_config('request.jwt.claim.sub','a1111111-1111-4111-8111-111111111111',true);
DO $$ BEGIN
 IF public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true THEN RAISE EXCEPTION 'Real session/MFA prerequisites not satisfied'; END IF;
 INSERT INTO public.native2_travel_preferences(user_id,enabled,country_code,selection_mode) VALUES(auth.uid(),true,'AZ','manual');
 INSERT INTO public.native2_travel_preferences(user_id,enabled,country_code,selection_mode) VALUES(auth.uid(),false,NULL,'manual')
 ON CONFLICT(user_id) DO UPDATE SET user_id=excluded.user_id,enabled=excluded.enabled,country_code=excluded.country_code,selection_mode=excluded.selection_mode,updated_at=now();
 IF NOT EXISTS(SELECT FROM public.native2_travel_preferences WHERE user_id=auth.uid() AND NOT enabled AND country_code IS NULL) THEN RAISE EXCEPTION 'Opt-out failed'; END IF;
 BEGIN UPDATE public.native2_travel_preferences SET country_code='AZ' WHERE user_id=auth.uid(); RAISE EXCEPTION 'Disabled country retained'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN UPDATE public.native2_travel_preferences SET selection_mode='foreground' WHERE user_id=auth.uid(); RAISE EXCEPTION 'Foreground tracking allowed'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN INSERT INTO public.native2_travel_preferences(user_id,enabled,country_code) VALUES('b2222222-2222-4222-8222-222222222222',true,'US'); RAISE EXCEPTION 'Foreign insert allowed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN UPDATE public.native2_travel_preferences SET user_id='b2222222-2222-4222-8222-222222222222' WHERE user_id=auth.uid(); RAISE EXCEPTION 'Owner changed'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: owner upsert, opt-out, manual-only, cross-owner insert/reassignment denial';
END $$;
SELECT set_config('request.jwt.claims','{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal1","session_id":"b4444444-4444-4444-8444-444444444444","is_anonymous":false}',true);
SELECT set_config('request.jwt.claim.sub','b2222222-2222-4222-8222-222222222222',true);
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.native2_travel_preferences) THEN RAISE EXCEPTION 'Foreign preference leaked'; END IF;
 UPDATE public.native2_travel_preferences SET enabled=true,country_code='US' WHERE user_id='a1111111-1111-4111-8111-111111111111';
 IF FOUND THEN RAISE EXCEPTION 'Foreign update allowed'; END IF;
 DELETE FROM public.native2_travel_preferences WHERE user_id='a1111111-1111-4111-8111-111111111111';
 IF FOUND THEN RAISE EXCEPTION 'Foreign delete allowed'; END IF;
 INSERT INTO public.native2_travel_preferences(user_id,enabled,country_code) VALUES(auth.uid(),true,'US');
 RAISE NOTICE 'PASS: second owner isolation and independent preference';
END $$;
SELECT set_config('request.jwt.claims','{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal1","session_id":"b4444444-4444-4444-8444-444444444444","is_anonymous":true}',true);
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.native2_travel_preferences) THEN RAISE EXCEPTION 'Anonymous-auth session leaked'; END IF;
END $$;
SELECT set_config('request.jwt.claims','{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal1","session_id":"b4444444-4444-4444-8444-444444444444","client_id":"fixture-oauth-client"}',true);
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.native2_travel_preferences) THEN RAISE EXCEPTION 'OAuth client leaked'; END IF;
END $$;
RESET ROLE;
SET LOCAL ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM * FROM public.native2_travel_preferences; RAISE EXCEPTION 'Anon table grant leaked'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
DELETE FROM auth.sessions WHERE id='b4444444-4444-4444-8444-444444444444';
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claims','{"sub":"b2222222-2222-4222-8222-222222222222","role":"authenticated","aal":"aal1","session_id":"b4444444-4444-4444-8444-444444444444","is_anonymous":false}',true);
DO $$ BEGIN
 IF EXISTS(SELECT FROM public.native2_travel_preferences) THEN RAISE EXCEPTION 'Revoked session leaked'; END IF;
 BEGIN INSERT INTO public.native2_travel_preferences(user_id,enabled,country_code) VALUES(auth.uid(),true,'US'); RAISE EXCEPTION 'Revoked session wrote'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 RAISE NOTICE 'PASS: anonymous, OAuth-client and revoked-session denial';
END $$;
RESET ROLE;
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_class WHERE oid='public.native2_travel_preferences'::regclass AND relrowsecurity AND relforcerowsecurity)
 OR has_table_privilege('anon','public.native2_travel_preferences','SELECT')
 OR has_table_privilege('service_role','public.native2_travel_preferences','SELECT')
 THEN RAISE EXCEPTION 'Unexpected effective grants or RLS state'; END IF;
 IF (SELECT count(*) FROM public.native2_travel_preferences)<>2 THEN RAISE EXCEPTION 'Unexpected preference count'; END IF;
 RAISE NOTICE 'PASS: forced RLS and effective grant boundary';
END $$;
