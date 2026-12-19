-- Disposable synthetic database, after the review-only candidate. Never run against an existing project.
DO $$
DECLARE
 a uuid:='00000000-0000-4000-8000-000000000001';
 b uuid:='00000000-0000-4000-8000-000000000002';
 club uuid:='00000000-0000-4000-8000-000000000003';
 claim uuid:='00000000-0000-4000-8000-000000000004';
 version uuid; changed uuid;
BEGIN
 IF has_function_privilege('authenticated','public.save_club_branding(uuid,text,uuid,uuid,text,text,text,bytea)','EXECUTE')
 OR has_table_privilege('anon','public.club_branding','SELECT') THEN RAISE EXCEPTION 'Unexpected client permissions'; END IF;
 INSERT INTO public.profiles(id,account_type,moderation_status) VALUES(a,'manager','normal'),(b,'manager','normal');
 INSERT INTO public.profile_claim_requests(id,requester_id,entity_type,entity_id,team_directory,status)
 VALUES(claim,a,'team',club,'men','approved');
 IF NOT public.reserve_club_branding(a,'men',club) OR public.reserve_club_branding(a,'men',club) THEN RAISE EXCEPTION 'Attempt limit failed'; END IF;
 IF public.save_club_branding(b,'men',club,NULL,'courtside','','keep',NULL) IS NOT NULL OR
 public.save_club_branding(a,'women',club,NULL,'courtside','','keep',NULL) IS NOT NULL THEN RAISE EXCEPTION 'Wrong scope accepted'; END IF;
 version:=public.save_club_branding(a,'men',club,NULL,'baseline','Club intro','replace',decode('ffd8ff00000000000000ffd9','hex'));
 IF version IS NULL OR NOT EXISTS(SELECT FROM public.club_branding_summary WHERE club_id=club AND has_cover AND intro='Club intro') THEN RAISE EXCEPTION 'Brand save absent'; END IF;
 IF public.save_club_branding(a,'men',club,NULL,'hardwood','','keep',NULL) IS NOT NULL THEN RAISE EXCEPTION 'Stale version accepted'; END IF;
 changed:=public.save_club_branding(a,'men',club,version,'hardwood','New intro','keep',NULL);
 IF changed IS NULL OR NOT EXISTS(SELECT FROM public.club_branding_summary WHERE club_id=club AND has_cover AND revision=changed) THEN RAISE EXCEPTION 'Style change discarded cover'; END IF;
 version:=public.save_club_branding(a,'men',club,changed,'hardwood','','remove',NULL);
 IF version IS NULL OR EXISTS(SELECT FROM public.club_branding_summary WHERE club_id=club AND has_cover) THEN RAISE EXCEPTION 'Cover removal not confirmed'; END IF;
 UPDATE public.profile_claim_requests SET status='rejected' WHERE id=claim;
 IF public.save_club_branding(a,'men',club,version,'hardwood','','keep',NULL) IS NOT NULL THEN RAISE EXCEPTION 'Revoked claim accepted'; END IF;
 DELETE FROM public.profile_claim_requests WHERE id=claim;
 IF EXISTS(SELECT FROM public.club_branding) OR EXISTS(SELECT FROM public.club_branding_limits) THEN RAISE EXCEPTION 'Claim erasure left data'; END IF;
END $$;
