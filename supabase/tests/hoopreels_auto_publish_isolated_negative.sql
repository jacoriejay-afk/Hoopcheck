DO $test$ BEGIN
 IF (SELECT auto_publish_enabled FROM hoopcheck_reel_submission_private.config WHERE singleton) IS DISTINCT FROM false THEN RAISE EXCEPTION 'Auto publish default not held'; END IF;
 IF has_function_privilege('authenticated','public.finalize_clean_reel_scan(uuid,uuid,text,text)','EXECUTE')
 OR has_function_privilege('anon','public.finalize_clean_reel_scan(uuid,uuid,text,text)','EXECUTE')
 OR NOT has_function_privilege('service_role','public.finalize_clean_reel_scan(uuid,uuid,text,text)','EXECUTE') THEN RAISE EXCEPTION 'Unexpected grants'; END IF;
 PERFORM set_config('request.jwt.claims','{"role":"authenticated"}',true);
 BEGIN PERFORM public.finalize_clean_reel_scan(NULL,NULL,NULL,NULL);
  RAISE EXCEPTION 'Unexpected authenticated acceptance';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 PERFORM set_config('request.jwt.claims','{"role":"service_role"}',true);
 IF public.finalize_clean_reel_scan('ac1df737-a813-4f27-8315-1a4037279ccb','48a3c69a-d270-40bc-bf6f-c5fd68419c27','asset_fixture','job_fixture') IS DISTINCT FROM false THEN
  RAISE EXCEPTION 'Missing post unexpectedly accepted';END IF;
 IF hoopcheck_reel_submission_private.catalog() IS DISTINCT FROM '[]'::jsonb THEN RAISE EXCEPTION 'Catalog should stay off';END IF;
END $test$;
