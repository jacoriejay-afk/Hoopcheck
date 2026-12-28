-- REVIEW ONLY. Exact signed synthetic V9 source/comment retirement; Test only.
-- No service/table grant, user deletion, provider, forced expiry or actual
-- cleanup at install. Separate owner-approved cleanup run/cascade digest.
BEGIN;
SET LOCAL lock_timeout='4s'; SET LOCAL statement_timeout='20s';
CREATE TABLE hoopcheck_v9_provision_private.source_cleanup_receipt(
 permit_id uuid PRIMARY KEY REFERENCES hoopcheck_v9_provision_private.permit(id),
 owner_id uuid NOT NULL,post_id uuid NOT NULL UNIQUE,post_sha text NOT NULL CHECK(post_sha~'^[0-9a-f]{64}$'),
 comment_id uuid,comment_sha text,attachment_id uuid,attachment_sha text,removed_media_bytes integer NOT NULL CHECK(removed_media_bytes BETWEEN 0 AND 65536),
 cleanup_run text NOT NULL,cleanup_revision text NOT NULL,catalog_sha text NOT NULL CHECK(catalog_sha~'^[0-9a-f]{64}$'),completed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((comment_id IS NULL AND comment_sha IS NULL) OR (comment_id IS NOT NULL AND comment_sha~'^[0-9a-f]{64}$')),
 CHECK((attachment_id IS NULL AND attachment_sha IS NULL AND removed_media_bytes=0) OR (attachment_id IS NOT NULL AND attachment_sha~'^[0-9a-f]{64}$' AND removed_media_bytes>0))
);
ALTER TABLE hoopcheck_v9_provision_private.source_cleanup_receipt ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON hoopcheck_v9_provision_private.source_cleanup_receipt FROM PUBLIC,anon,authenticated,service_role;

CREATE FUNCTION hoopcheck_v9_provision_private.source_cleanup_graph_ok()
RETURNS boolean LANGUAGE sql STABLE SET search_path TO pg_catalog,public AS $f$
 WITH RECURSIVE rels(oid) AS (SELECT unnest(ARRAY['public.feed_posts'::regclass,'public.feed_post_comments'::regclass,'hoopcheck_comment_attachment_private.inline_media'::regclass]::oid[]) UNION SELECT c.conrelid FROM pg_constraint c JOIN rels r ON c.confrelid=r.oid WHERE c.contype='f' AND c.confdeltype IN ('c','n','d')),
 keys AS (SELECT c.conrelid::regclass::text tbl,c.conname::text name,pg_get_constraintdef(c.oid,true) def FROM pg_constraint c WHERE c.contype='f' AND c.confrelid IN(SELECT oid FROM rels)),
 trigs AS (SELECT t.tgrelid::regclass::text tbl,t.tgname::text name,t.tgenabled::text enabled,pg_get_triggerdef(t.oid,true) def,p.oid::regprocedure::text func,md5(p.prosrc) body,md5(pg_get_functiondef(p.oid)) full_def FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid WHERE NOT t.tgisinternal AND t.tgrelid IN(SELECT oid FROM rels) AND (t.tgtype&8)=8)
 SELECT (SELECT count(*) FROM rels)=16 AND (SELECT count(*) FROM keys)=24 AND (SELECT md5(jsonb_agg(to_jsonb(k) ORDER BY tbl,name)::text) FROM keys k) IS NOT DISTINCT FROM 'a9587e88e1d249232c10146e74a7e20a'
 AND (SELECT count(*) FROM trigs)=4 AND (SELECT md5(jsonb_agg(to_jsonb(t) ORDER BY tbl,name)::text) FROM trigs t) IS NOT DISTINCT FROM '9cfcd3b6d01b468b31706d979fa3d1dd'
 AND (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_feed_media_cleanup.references_of(jsonb)')) IS NOT DISTINCT FROM 'a2485e8c7b3652a5140b9f5a9906f2b5'
 AND (SELECT md5(prosrc) FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_feed_media_cleanup.ordinary_owned_ref(text,uuid)')) IS NOT DISTINCT FROM 'd3f0f3144b4ea8a6b8e00c9d081d9583'
 AND hoopcheck_v9_provision_private.source_catalog_ok() IS TRUE;
$f$;
REVOKE ALL ON FUNCTION hoopcheck_v9_provision_private.source_cleanup_graph_ok() FROM PUBLIC,anon,authenticated,service_role;

-- Signed owner only. Original V9 session while still in memory for the
-- successful run; pre-provenance failure recovery separately binds an actual
-- cleanup session from the same marked owner. Never accepts a target ID.
CREATE FUNCTION public.v9_provision_remove_source_exact(p_id uuid,p_cleanup_run text,p_cleanup_revision text,p_catalog_sha text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $f$
DECLARE p hoopcheck_v9_provision_private.permit;v hoopcheck_v9_qualification_private.permits;r hoopcheck_v9_provision_private.cleanup_approval;f public.feed_posts%ROWTYPE;c public.feed_post_comments%ROWTYPE;m hoopcheck_comment_attachment_private.inline_media%ROWTYPE;uid uuid;sid uuid;cid uuid;ch text;aid uuid;ah text;removed integer:=0;has_v boolean;
BEGIN
 uid:=auth.uid();
 IF uid IS NULL OR auth.jwt()->>'role' IS DISTINCT FROM 'authenticated' OR auth.jwt()?'client_id' OR coalesce(auth.jwt()->>'is_anonymous','false')<>'false' OR public.confirm_active_account_session() IS DISTINCT FROM true OR hoopcheck_security.mfa_satisfied() IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Signed cleanup held' USING ERRCODE='42501'; END IF;
 SELECT * INTO STRICT p FROM hoopcheck_v9_provision_private.permit WHERE id=p_id AND owner_id=uid FOR UPDATE NOWAIT;
 IF p.post_id IS NULL OR p.source_post_sha IS NULL OR p_catalog_sha IS NULL OR p_catalog_sha!~'^[0-9a-f]{64}$'
 OR EXISTS(SELECT FROM hoopcheck_v9_provision_private.source_cleanup_receipt WHERE permit_id=p.id)
 THEN RAISE EXCEPTION 'Exact cleanup held'; END IF;
 LOCK TABLE public.feed_posts,public.feed_post_comments,public.feed_poll_votes,public.feed_post_archives,public.feed_post_bookmarks,public.feed_post_checks,hoopcheck_comment_attachment_private.inline_media,hoopcheck_comment_checks_private.hoopfeed_checks,hoopcheck_reel_submission_private.approved_sources,hoopcheck_reel_submission_private.requests,hoopcheck_story_inspection.publications,hoopfeed_check_alert_private.source,hoopfeed_comment_alert_private.source,hoopfeed_text_receipt_private.claim,private.story_checks,private.story_reactions IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 LOCK TABLE hoopcheck_comment_attachment_private.journal,hoopcheck_comment_attachment_private.inline_limits IN SHARE ROW EXCLUSIVE MODE NOWAIT;
 LOCK TABLE public.feed_posting_activity,hoopcheck_export_private.jobs,hoopcheck_export_private.records,hoopcheck_export_private.inline_comment_items,hoopcheck_v9_qualification_private.scheduler_fence IN SHARE MODE NOWAIT;
 IF hoopcheck_v9_provision_private.source_cleanup_graph_ok() IS DISTINCT FROM true OR NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='held' AND permit_id=p.id AND run_id=p.run_id AND revision=p.revision)
 OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(uid,p.observer_id))
 OR NOT EXISTS(SELECT FROM auth.users u WHERE u.id=uid AND u.email='export-v9-'||p.id::text||'@example.invalid' AND u.raw_app_meta_data->>'hc_v9_fixture_permit'=p.id::text AND u.raw_app_meta_data->>'hc_v9_fixture_slot'='owner')
 THEN RAISE EXCEPTION 'Cleanup source/catalog or unexpected activity held'; END IF;
 SELECT * INTO v FROM hoopcheck_v9_qualification_private.permits WHERE id=p.id FOR UPDATE NOWAIT; has_v:=FOUND;
 IF has_v THEN
  IF p.state<>'provenance-bound' OR v.owner_id IS DISTINCT FROM uid OR v.post_id IS DISTINCT FROM p.post_id OR v.cleanup_run_id IS DISTINCT FROM p_cleanup_run OR v.cleanup_revision IS DISTINCT FROM p_cleanup_revision OR v.cleanup_catalog_sha IS DISTINCT FROM p_catalog_sha OR v.cleanup_authorized_at IS NULL
   OR v.state NOT IN('held','provider-reviewed') OR hoopcheck_v9_qualification_private.cleanup_controls(v) IS DISTINCT FROM true
   OR NOT EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE id=v.job_id AND owner_id=uid AND state IN('cancelled','expired') AND row_count=0)
   OR EXISTS(SELECT FROM hoopcheck_export_private.records WHERE job_id=v.job_id)
   OR EXISTS(SELECT FROM hoopcheck_export_private.inline_comment_items WHERE job_id=v.job_id)
  THEN RAISE EXCEPTION 'V9 cleanup approval held'; END IF;
  sid:=v.session_id;cid:=v.comment_id;
 ELSE
  SELECT * INTO STRICT r FROM hoopcheck_v9_provision_private.cleanup_approval WHERE subject_id=p.id AND cleanup_run=p_cleanup_run AND cleanup_revision=p_cleanup_revision FOR UPDATE NOWAIT;
  IF p.state<>'held' OR r.claimed_at IS NULL OR r.sealed_at IS NOT NULL OR r.expected_owner IS DISTINCT FROM uid OR r.expected_post IS DISTINCT FROM p.post_id OR r.catalog_sha IS DISTINCT FROM p_catalog_sha OR r.cleanup_owner_session IS NULL OR hoopcheck_v9_provision_private.dark_controls() IS DISTINCT FROM true
  THEN RAISE EXCEPTION 'Pre-provenance cleanup approval held'; END IF;
  sid:=r.cleanup_owner_session;
 END IF;
 IF auth.jwt()->>'session_id' IS DISTINCT FROM sid::text OR hoopcheck_comment_attachment_private.live(uid,sid) IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Actual cleanup session held'; END IF;
 SELECT * INTO STRICT f FROM public.feed_posts WHERE id=p.post_id AND author_id=uid FOR UPDATE NOWAIT;
 IF encode(sha256(convert_to(to_jsonb(f)::text,'UTF8')),'hex') IS DISTINCT FROM p.source_post_sha
 OR f.body IS DISTINCT FROM 'Synthetic HoopCheck V9 export source.' OR f.post_kind IS DISTINCT FROM 'discussion' OR f.community_visible IS DISTINCT FROM false OR f.image_url IS NOT NULL OR coalesce(f.image_urls,'[]'::jsonb)<>'[]'::jsonb OR f.video_url IS NOT NULL OR f.shared_post_id IS NOT NULL
 OR EXISTS(SELECT FROM public.feed_posts WHERE shared_post_id=f.id OR (author_id=uid AND id<>f.id))
 OR EXISTS(SELECT FROM public.feed_poll_votes WHERE post_id=f.id)
 OR EXISTS(SELECT FROM public.feed_post_archives WHERE post_id=f.id)
 OR EXISTS(SELECT FROM public.feed_post_bookmarks WHERE post_id=f.id)
 OR EXISTS(SELECT FROM public.feed_post_checks WHERE post_id=f.id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.approved_sources WHERE post_id=f.id)
 OR EXISTS(SELECT FROM hoopcheck_reel_submission_private.requests WHERE post_id=f.id)
 OR EXISTS(SELECT FROM hoopcheck_story_inspection.publications WHERE post_id=f.id)
 OR EXISTS(SELECT FROM hoopfeed_check_alert_private.source WHERE post_id=f.id)
 OR EXISTS(SELECT FROM hoopfeed_comment_alert_private.source WHERE post_id=f.id OR comment_id=cid OR parent_id=cid)
 OR EXISTS(SELECT FROM hoopfeed_text_receipt_private.claim WHERE post_id=f.id OR comment_id=cid OR parent_id=cid)
 OR EXISTS(SELECT FROM private.story_checks WHERE post_id=f.id)
 OR EXISTS(SELECT FROM private.story_reactions WHERE post_id=f.id)
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE post_id=f.id AND (cid IS NULL OR id IS DISTINCT FROM cid OR author_id IS DISTINCT FROM uid OR parent_id IS NOT NULL))
 OR EXISTS(SELECT FROM public.feed_post_comments WHERE parent_id=cid)
 OR EXISTS(SELECT FROM hoopcheck_comment_checks_private.hoopfeed_checks WHERE comment_id=cid)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media WHERE parent_id=cid OR (post_id=f.id AND (cid IS NULL OR comment_id IS DISTINCT FROM cid OR owner IS DISTINCT FROM uid)))
 THEN RAISE EXCEPTION 'Exact source cascade scope held'; END IF;
 IF cid IS NOT NULL THEN
  SELECT * INTO c FROM public.feed_post_comments WHERE id=cid AND post_id=f.id AND author_id=uid FOR UPDATE NOWAIT;
  IF FOUND THEN
   IF encode(sha256(convert_to(c.body,'UTF8')),'hex') IS DISTINCT FROM v.text_sha THEN RAISE EXCEPTION 'Synthetic comment drift held'; END IF;
   ch:=encode(sha256(convert_to(to_jsonb(c)::text,'UTF8')),'hex');
   SELECT * INTO m FROM hoopcheck_comment_attachment_private.inline_media WHERE post_id=f.id AND comment_id=cid AND owner=uid FOR UPDATE NOWAIT;
   IF FOUND THEN
    IF m.admission_id IS DISTINCT FROM v.admission_id OR m.canonical_sha IS DISTINCT FROM v.canonical_sha OR m.media_type IS DISTINCT FROM 'image/jpeg' OR octet_length(m.media) IS DISTINCT FROM v.media_bytes OR encode(sha256(m.media),'hex') IS DISTINCT FROM v.canonical_sha
     OR (SELECT count(*) FROM hoopcheck_comment_attachment_private.inline_media)<>1
     OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.journal j WHERE j.admission_id=v.admission_id AND j.object_id=v.object_id AND j.owner=uid AND j.post_id=f.id AND j.comment_id=cid AND j.parent_id IS NULL AND j.inline_transport AND j.stage='committed' AND j.canonical_sha=v.canonical_sha AND j.media_type='image/jpeg' AND j.review_proof=v.id)
     OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits WHERE singleton AND NOT accepted AND used_bytes=v.media_bytes)
    THEN RAISE EXCEPTION 'Synthetic inline attachment drift held'; END IF;
    aid:=v.object_id;ah:=v.canonical_sha;removed:=octet_length(m.media);
   END IF;
   DELETE FROM public.feed_post_comments WHERE id=cid AND post_id=f.id AND author_id=uid;
   IF NOT FOUND THEN RAISE EXCEPTION 'Exact comment removal unconfirmed'; END IF;
  ELSE cid:=NULL;
  END IF;
 END IF;
 IF EXISTS(SELECT FROM public.feed_post_comments WHERE post_id=f.id)
 OR EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_media)
 OR NOT EXISTS(SELECT FROM hoopcheck_comment_attachment_private.inline_limits WHERE singleton AND NOT accepted AND used_bytes=0)
 THEN RAISE EXCEPTION 'Comment/attachment cleanup not confirmed'; END IF;
 DELETE FROM public.feed_posts WHERE id=f.id AND author_id=uid;
 IF NOT FOUND OR EXISTS(SELECT FROM public.feed_posts WHERE id=f.id)
 OR EXISTS(SELECT FROM public.feed_posting_activity WHERE user_id IN(uid,p.observer_id))
 THEN RAISE EXCEPTION 'Exact source absence not confirmed'; END IF;
 INSERT INTO hoopcheck_v9_provision_private.source_cleanup_receipt(permit_id,owner_id,post_id,post_sha,comment_id,comment_sha,attachment_id,attachment_sha,removed_media_bytes,cleanup_run,cleanup_revision,catalog_sha)
 VALUES(p.id,uid,f.id,p.source_post_sha,cid,ch,aid,ah,removed,p_cleanup_run,p_cleanup_revision,p_catalog_sha);
 RETURN jsonb_build_object('state','source-cleaned','permit',p.id,'postId',f.id,'commentRemoved',cid IS NOT NULL,'mediaBytesRemoved',removed);
END $f$;
REVOKE ALL ON FUNCTION public.v9_provision_remove_source_exact(uuid,text,text,text) FROM PUBLIC,anon,authenticated,service_role;
-- No unexpected posting_activity deletion: actual route has no service INSERT
-- and the exact protected route must receive 42501. Unexpected row is held,
-- never discarded absent separate actual source event provenance and approval.
ROLLBACK;
