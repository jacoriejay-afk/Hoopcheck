-- REVIEW ONLY: exact isolated synthetic source write. Canonical route executes
-- real moderation and all existing source checks, then a fixed protected RPC
-- substitutes for Test's deliberately absent service feed_posts table INSERT.
-- Not production service ACL proof. No generic owner/body selector, grant,
-- permit, actor, product flag, source or provider effect at installation.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
CREATE FUNCTION hoopcheck_v9_provision_private.source_catalog_ok()
RETURNS boolean LANGUAGE sql STABLE SET search_path TO pg_catalog,public AS $f$
 SELECT EXISTS(SELECT FROM pg_class c WHERE c.oid=to_regclass('public.feed_posts') AND c.relkind='r' AND c.relowner='postgres'::regrole AND c.relrowsecurity AND c.relacl::text='{postgres=arwdDxtm/postgres,authenticated=r/postgres}')
 AND has_table_privilege('service_role',to_regclass('public.feed_posts'),'SELECT') IS FALSE
 AND has_table_privilege('service_role',to_regclass('public.feed_posts'),'INSERT') IS FALSE
 AND has_table_privilege('authenticated',to_regclass('public.feed_posts'),'DELETE') IS FALSE
 AND (SELECT count(*) FROM pg_attribute a WHERE a.attrelid=to_regclass('public.feed_posts') AND a.attnum>0 AND NOT a.attisdropped)=29
 AND NOT EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=to_regclass('public.feed_posts') AND a.attnum>0 AND NOT a.attisdropped AND (has_column_privilege('service_role',a.attrelid,a.attnum,'SELECT') OR has_column_privilege('service_role',a.attrelid,a.attnum,'INSERT') OR NOT has_column_privilege('authenticated',a.attrelid,a.attnum,'SELECT')))
 AND (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='feed_posts')=7
 AND NOT EXISTS(SELECT FROM (VALUES ('eligible community photo stories read','SELECT','PERMISSIVE','cdb15a8163fa0de9aa27ddf8adb4c50a'),('hoopcheck_deletion_freeze','ALL','RESTRICTIVE','85eb96461b5bafa26751b073dc664ebb'),('player experience feed insert','INSERT','PERMISSIVE','d3e052adf79de46da2b4b8da7e142e61'),('player feed post delete own','DELETE','PERMISSIVE','fb29d0add93020fcbfb365b2663f041a'),('player feed post update own','UPDATE','PERMISSIVE','79458fc975924616b4b07b201a334d1c'),('reviewed_story_video_read_guard','SELECT','RESTRICTIVE','e4b2fa2647f13c720796d173c7817d30'),('unified hoopfeed approved posts read','SELECT','PERMISSIVE','9ea91ab2e8f89ec49a1ad47639d71b80')) v(n,c,m,h)
 WHERE NOT EXISTS(SELECT FROM pg_policies p WHERE p.schemaname='public' AND p.tablename='feed_posts' AND p.policyname=v.n AND p.cmd=v.c AND p.permissive=v.m AND p.roles=ARRAY['authenticated'::name] AND md5(coalesce(p.qual,'')||coalesce(p.with_check,''))=v.h))
 AND (SELECT count(*) FROM pg_trigger WHERE tgrelid=to_regclass('public.feed_posts') AND NOT tgisinternal)=7
 AND NOT EXISTS(SELECT FROM (VALUES
 ('feed_media_capture_deleted','d166272ac3273d253455c4b11ac9d2ff','52904eedd65ecf443a5edb5c646c3eb3','CREATE TRIGGER feed_media_capture_deleted AFTER DELETE ON feed_posts FOR EACH ROW EXECUTE FUNCTION hoopcheck_feed_media_cleanup.capture_deleted()'),
 ('feed_media_guard_attachment','b31e30499f45b72f752da751cc2014ee','5f8400d28029f7132f1c55f346748f57','CREATE TRIGGER feed_media_guard_attachment BEFORE INSERT OR UPDATE OF image_url, image_urls, video_url ON feed_posts FOR EACH ROW EXECUTE FUNCTION hoopcheck_feed_media_cleanup.guard_new_attachment()'),
 ('hc_guard_new_feed_publication','a9880e4b6e1f364ab4f45bff27c4dc12','5a635e4cee5ef48cde33badd2d47f47b','CREATE TRIGGER hc_guard_new_feed_publication BEFORE INSERT ON feed_posts FOR EACH ROW EXECUTE FUNCTION private.hc_guard_new_feed_publication()'),
 ('inline_media_purge_withdrawn_post','95d29ad159047f0e34bfbf6b10dac451','cdf4132ad1e4c8db19053661bf274448','CREATE TRIGGER inline_media_purge_withdrawn_post AFTER UPDATE OF status, expires_at, post_kind ON feed_posts FOR EACH ROW EXECUTE FUNCTION hoopcheck_comment_attachment_private.inline_purge_withdrawn_post()'),
 ('retire_check_post_update','60f8b38089570fcc7e0088cd313d5608','70b5ef6f4c6bd383457fa637baa9d1d0','CREATE TRIGGER retire_check_post_update BEFORE UPDATE ON feed_posts FOR EACH ROW EXECUTE FUNCTION hoopfeed_check_alert_private.retire_source_update()'),
 ('retire_comment_alert_post_update','9aed32cfe3fa62497e1609ebc8ccac50','e6dc1832884ec01af5a21689e84d579f','CREATE TRIGGER retire_comment_alert_post_update BEFORE UPDATE ON feed_posts FOR EACH ROW EXECUTE FUNCTION hoopfeed_comment_alert_private.retire_source_update()'),
 ('reviewed_story_video_write_guard','b8b786e57569e5f89b6fa0cfa0d8ba61','4e544389acc1a42327700598c8aeb322','CREATE TRIGGER reviewed_story_video_write_guard BEFORE INSERT OR UPDATE ON feed_posts FOR EACH ROW EXECUTE FUNCTION hoopcheck_story_inspection.guard_published_video()')) v(n,h,fullh,d)
 WHERE NOT EXISTS(SELECT FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE t.tgrelid=to_regclass('public.feed_posts') AND t.tgname=v.n AND NOT t.tgisinternal AND t.tgenabled='O' AND pg_get_triggerdef(t.oid,true)=v.d AND md5(p.prosrc)=v.h AND md5(pg_get_functiondef(p.oid))=v.fullh))
 AND EXISTS(SELECT FROM pg_class c WHERE c.oid=to_regclass('public.feed_posting_activity') AND c.relowner='postgres'::regrole AND c.relrowsecurity AND c.relacl::text='{postgres=arwdDxtm/postgres}')
 AND has_table_privilege('service_role',to_regclass('public.feed_posting_activity'),'INSERT') IS FALSE
 AND NOT EXISTS(SELECT FROM pg_attribute a WHERE a.attrelid=to_regclass('public.feed_posting_activity') AND a.attnum>0 AND NOT a.attisdropped AND has_column_privilege('service_role',a.attrelid,a.attnum,'INSERT'))
 AND NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='feed_posting_activity');
$f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.source_catalog_ok() FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION public.v9_provision_write_source_exact(p_id uuid,p_run text,p_revision text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit; f public.feed_posts%ROWTYPE; h text;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Source write held' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT p FROM hoopcheck_v9_provision_private.permit WHERE id=p_id AND run_id=p_run AND revision=p_revision FOR UPDATE NOWAIT;
 LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence,public.feed_posting_activity IN SHARE MODE NOWAIT;
 LOCK TABLE public.feed_posts IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 IF p.project_ref<>'oibsppyngtbfaitlxlvl' OR p.state<>'source-writing' OR p.expires_at<=clock_timestamp() OR p.source_write_authorized_at IS NULL
 OR p.source_written_at IS NOT NULL OR p.post_id IS NOT NULL OR p.source_post_sha IS NOT NULL
 OR p.source_provider_request_sha IS DISTINCT FROM '292c2570f780c94d22d805f15d2809622a7ba66cbd9e7b87b7d092722e9c7581'
 OR coalesce(p.source_provider_response_sha,'')!~'^[0-9a-f]{64}$'
 OR hoopcheck_v9_provision_private.source_catalog_ok() IS DISTINCT FROM true
 OR hoopcheck_v9_provision_private.dark_controls() IS DISTINCT FROM true
 OR hoopcheck_v9_provision_private.exact_entitlement(p) IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p.id AND run_id=p.run_id AND revision=p.revision)
 OR hoopcheck_comment_attachment_private.live(p.owner_id,p.owner_session) IS DISTINCT FROM true
 OR hoopcheck_comment_attachment_private.live(p.observer_id,p.observer_session) IS DISTINCT FROM true
 OR NOT EXISTS(SELECT FROM public.profiles WHERE id=p.owner_id AND account_type='fan' AND profile_visibility='private' AND is_adult AND moderation_status='normal')
 OR EXISTS(SELECT FROM public.feed_posts WHERE author_id IN(p.owner_id,p.observer_id))
 OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(p.owner_id,p.observer_id))
 OR NOT EXISTS(SELECT FROM public.hc_runtime_controls WHERE id=1 AND NOT feed_publication_paused)
 THEN RAISE EXCEPTION 'Exact source writer held'; END IF;
 -- All real canonical feed triggers fire. No media or provider IDs, no generic
 -- owner/body arguments. This fixed Test writer is reachable only after the
 -- protected original source route returned genuine moderation to its adapter.
 INSERT INTO public.feed_posts(author_id,body,image_url,image_urls,video_url,post_kind,poll_options,topic_tag,game_day_team,game_day_opponent,game_day_score_for,game_day_score_against,location_country,status,expires_at)
 VALUES(p.owner_id,'Synthetic HoopCheck V9 export source.',NULL,'[]'::jsonb,NULL,'discussion',NULL,NULL,NULL,NULL,NULL,NULL,NULL,'approved',NULL) RETURNING * INTO f;
 IF f.author_id IS DISTINCT FROM p.owner_id OR f.body IS DISTINCT FROM 'Synthetic HoopCheck V9 export source.' OR f.community_visible IS DISTINCT FROM false OR f.expires_at IS NOT NULL OR f.created_at<p.source_write_authorized_at OR f.created_at>p.expires_at THEN RAISE EXCEPTION 'Source write parity held'; END IF;
 h:=encode(sha256(convert_to(to_jsonb(f)::text,'UTF8')),'hex');
 UPDATE hoopcheck_v9_provision_private.permit SET state='source-written',post_id=f.id,source_post_sha=h,source_written_at=clock_timestamp() WHERE id=p.id AND state='source-writing' AND post_id IS NULL;
 IF NOT FOUND THEN RAISE EXCEPTION 'Source write replay held'; END IF;
 RETURN jsonb_build_object('state','source-written','project',p.project_ref,'permit',p.id,'run',p.run_id,'revision',p.revision,'postId',f.id,'postSha',h);
END $f$;
REVOKE ALL ON FUNCTION public.v9_provision_write_source_exact(uuid,text,text) FROM PUBLIC,anon,authenticated,service_role;
ROLLBACK;
