\set ON_ERROR_STOP on
-- Synthetic fixture only. No production credentials or data.
DO $guard$ BEGIN
 IF current_database()<>'hoopcheck_identity_tags_test' OR to_regclass('public.profiles') IS NOT NULL OR to_regnamespace('auth') IS NOT NULL THEN
  RAISE EXCEPTION 'Fresh identity tag fixture required';
 END IF;
END $guard$;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
-- Model the existing Supabase service role; never change a live role.
CREATE ROLE service_role NOLOGIN BYPASSRLS;
DO $roles$ BEGIN
 IF NOT (SELECT rolbypassrls FROM pg_roles WHERE rolname='service_role')
 OR EXISTS(SELECT 1 FROM pg_roles WHERE rolname IN ('anon','authenticated') AND rolbypassrls)
 THEN RAISE EXCEPTION 'Fixture role boundary mismatch'; END IF;
END $roles$;
CREATE SCHEMA storage;
CREATE TABLE storage.objects(id uuid PRIMARY KEY DEFAULT pg_catalog.gen_random_uuid(),bucket_id text NOT NULL,name text NOT NULL,version text,updated_at timestamptz,UNIQUE(bucket_id,name));
GRANT USAGE ON SCHEMA storage TO service_role;
GRANT SELECT ON storage.objects TO service_role;
INSERT INTO storage.objects(bucket_id,name,version,updated_at) VALUES
 ('feed-images','00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000101.jpg','v1',clock_timestamp()),
 ('feed-images','00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000102.jpg','v1',clock_timestamp()),
 ('feed-images','00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000103.jpg','v1',clock_timestamp()),
 ('hoopfeed-private-videos','00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000104.mp4','v1',clock_timestamp()),
 ('hoopfeed-private-videos','00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000105.mp4','v1',clock_timestamp());
CREATE TABLE public.profiles(id uuid PRIMARY KEY,account_type text,profile_visibility text,moderation_status text);
ALTER TABLE public.profiles ADD COLUMN username text;
CREATE TABLE public.membership_entitlements(user_id uuid PRIMARY KEY,plan text,status text,access_status text,current_period_end timestamptz);
-- Model the distinct live authorization view, not the display-oriented entitlement view.
CREATE VIEW public.membership_authorizations AS SELECT user_id,plan,CASE WHEN coalesce(access_status,'active') NOT IN ('active','trialing','pro','premium') THEN 'expired' ELSE status END AS status,access_status,current_period_end FROM public.membership_entitlements;
CREATE TABLE public.follow_relationships(follower_id uuid,target_id uuid,target_type text,PRIMARY KEY(follower_id,target_id,target_type));
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid,PRIMARY KEY(blocker_id,blocked_id));
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
CREATE TABLE public.feed_posts(id uuid PRIMARY KEY,author_id uuid REFERENCES public.profiles(id),status text,expires_at timestamptz,shared_post_id uuid,post_kind text,image_url text,image_urls jsonb NOT NULL DEFAULT '[]'::jsonb,video_url text);
CREATE TABLE public.feed_post_archives(post_id uuid,user_id uuid,PRIMARY KEY(post_id,user_id));
GRANT SELECT ON ALL TABLES IN SCHEMA public TO service_role;
GRANT UPDATE ON public.feed_posts TO service_role;
INSERT INTO public.profiles(id,account_type,profile_visibility,moderation_status) VALUES
 ('00000000-0000-0000-0000-000000000001','player','public','normal'),
 ('00000000-0000-0000-0000-000000000002','player','public','normal'),
 ('00000000-0000-0000-0000-000000000003','player','public','normal');
INSERT INTO public.membership_entitlements SELECT id,'pro','active','active',now()+interval '1 day' FROM public.profiles;
INSERT INTO public.follow_relationships VALUES
 ('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','player'),
 ('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001','player');
INSERT INTO public.feed_posts VALUES
 ('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000001','approved',null,null,'post','feed-images/00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000101.jpg','["feed-images/00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000101.jpg","feed-images/00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000102.jpg"]'::jsonb,null),
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001','approved',null,null,'post',null,'[]'::jsonb,'hoopfeed-private-videos/00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000104.mp4'),
 ('00000000-0000-0000-0000-000000000012','00000000-0000-0000-0000-000000000001','pending',null,null,'post',null,'[]'::jsonb,null),
 ('00000000-0000-0000-0000-000000000013','00000000-0000-0000-0000-000000000001','approved',null,null,'discussion','feed-images/00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000103.jpg','[]'::jsonb,null),
 ('00000000-0000-0000-0000-000000000014','00000000-0000-0000-0000-000000000001','approved',null,null,'discussion','feed-images/00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000103.jpg','[123,null]'::jsonb,null);
\ir ../../docs/sql/build24-identity-tags-candidate.sql
DO $acl$ BEGIN
 IF has_table_privilege('authenticated','public.hoopfeed_identity_tags','SELECT')
 OR has_table_privilege('anon','public.hoopfeed_identity_tags','INSERT')
 OR has_function_privilege('authenticated','public.hoopfeed_tag_create_candidate(uuid,uuid,uuid,text,integer)','EXECUTE')
 OR has_function_privilege('anon','public.hoopfeed_tag_list_candidate(uuid,uuid)','EXECUTE')
 OR has_function_privilege('authenticated','public.hoopfeed_tag_decide_candidate(uuid,uuid,uuid,text,integer,text)','EXECUTE')
 THEN RAISE EXCEPTION 'Client privilege leak'; END IF;
END $acl$;
SET ROLE service_role;
DO $urls$
DECLARE p public.feed_posts%rowtype; ref text; expected jsonb; canonical text:='https://ucbdceaieyenljcwlhnj.supabase.co/storage/v1/object/public/';
BEGIN
 SELECT * INTO p FROM public.feed_posts WHERE id='00000000-0000-0000-0000-000000000013';
 ref:=p.image_url;
 expected:=public.hoopfeed_tag_storage_identity(p);
 IF expected IS NULL THEN RAISE EXCEPTION 'Fixture object identity missing'; END IF;
 p.image_url:=canonical||ref;
 IF public.hoopfeed_tag_storage_identity(p) IS DISTINCT FROM expected THEN RAISE EXCEPTION 'Canonical legacy URL mismatch'; END IF;
 p.image_url:='https://foreign.example/storage/v1/object/public/'||ref;
 IF public.hoopfeed_tag_storage_identity(p) IS NOT NULL THEN RAISE EXCEPTION 'Foreign origin accepted'; END IF;
 p.image_url:=canonical||ref||'?token=fixture';
 IF public.hoopfeed_tag_storage_identity(p) IS NOT NULL THEN RAISE EXCEPTION 'Query-bearing media accepted'; END IF;
 p.image_url:=canonical||ref||'#fragment';
 IF public.hoopfeed_tag_storage_identity(p) IS NOT NULL THEN RAISE EXCEPTION 'Fragment-bearing media accepted'; END IF;
 p.image_url:=canonical||'hoopfeed-private-images/'||substr(ref,length('feed-images/')+1);
 IF public.hoopfeed_tag_storage_identity(p) IS NOT NULL THEN RAISE EXCEPTION 'Absolute private media accepted'; END IF;
 p.image_url:='feed-images/00000000-0000-0000-0000-000000000002/00000000-0000-0000-0000-000000000103.jpg';
 IF public.hoopfeed_tag_storage_identity(p) IS NOT NULL THEN RAISE EXCEPTION 'Cross-owner media accepted'; END IF;
END $urls$;
DO $test$
DECLARE a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002'; c uuid:='00000000-0000-0000-0000-000000000003';
 p uuid:='00000000-0000-0000-0000-000000000010'; v uuid:='00000000-0000-0000-0000-000000000011'; bad uuid:='00000000-0000-0000-0000-000000000012';
BEGIN
 IF public.hoopfeed_tag_create_candidate(p,a,b,'post',0) IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'Create failed'; END IF;
 IF public.hoopfeed_tag_create_candidate(p,a,b,'post',0) IS DISTINCT FROM 'duplicate' THEN RAISE EXCEPTION 'Duplicate failed'; END IF;
 IF public.hoopfeed_tag_create_candidate(p,b,a,'post',0) IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Forged owner'; END IF;
 IF public.hoopfeed_tag_create_candidate(p,a,c,'post',0) IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Unfollowed target'; END IF;
 IF public.hoopfeed_tag_create_candidate(bad,a,b,'post',0) IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Unapproved post'; END IF;
 IF public.hoopfeed_tag_create_candidate('00000000-0000-0000-0000-000000000014',a,b,'photo',1) IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Invalid JSON media'; END IF;
 IF public.hoopfeed_tag_create_candidate('00000000-0000-0000-0000-000000000014',a,b,'photo',2) IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Null JSON media'; END IF;
 IF public.hoopfeed_tag_create_candidate('00000000-0000-0000-0000-000000000013',a,b,'photo',2) IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Missing legacy photo'; END IF;
 IF public.hoopfeed_tag_create_candidate(p,a,b,'photo',3) IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Missing photo'; END IF;
 IF public.hoopfeed_tag_create_candidate(p,a,b,'video',0) IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Missing video'; END IF;
 IF public.hoopfeed_tag_create_candidate(p,a,b,'photo',2) IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'Photo tag failed'; END IF;
 IF public.hoopfeed_tag_create_candidate(v,a,b,'video',0) IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'Video tag failed'; END IF;
 IF public.hoopfeed_tag_decide_candidate(p,a,b,'post',0,'accept') IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Author self-accept'; END IF;
 IF public.hoopfeed_tag_decide_candidate(p,b,b,'post',0,'accept') IS DISTINCT FROM 'accepted' THEN RAISE EXCEPTION 'Consent failed'; END IF;
 IF public.hoopfeed_tag_decide_candidate(p,c,b,'post',0,'remove') IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Third-party remove'; END IF;
 IF EXISTS(SELECT 1 FROM public.hoopfeed_tag_list_candidate(c,null)) THEN RAISE EXCEPTION 'Third-party read'; END IF;
 IF (SELECT count(*) FROM public.hoopfeed_tag_list_candidate(b,null))<>3 THEN RAISE EXCEPTION 'Participant read failed'; END IF;
 IF public.hoopfeed_tag_create_candidate('00000000-0000-0000-0000-000000000013',a,b,'photo',1) IS DISTINCT FROM 'pending' THEN RAISE EXCEPTION 'Legacy photo fallback failed'; END IF;
 IF public.hoopfeed_tag_decide_candidate(p,b,b,'post',0,'remove') IS DISTINCT FROM 'removed' THEN RAISE EXCEPTION 'Removal failed'; END IF;
 IF public.hoopfeed_tag_create_candidate(p,a,b,'post',0) IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Retag after removal'; END IF;
END $test$;
RESET ROLE;
INSERT INTO public.user_blocks VALUES('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000001');
SET ROLE service_role;
DO $block$ BEGIN
 IF EXISTS(SELECT 1 FROM public.hoopfeed_tag_list_candidate('00000000-0000-0000-0000-000000000002',null)) THEN RAISE EXCEPTION 'Reverse-block read'; END IF;
 IF public.hoopfeed_tag_decide_candidate('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002','photo',2,'accept') IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Reverse-block acceptance'; END IF;
END $block$;
RESET ROLE;
DELETE FROM public.user_blocks;
INSERT INTO public.feed_post_archives VALUES('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000002');
SET ROLE service_role;
DO $archive$ BEGIN
 IF EXISTS(SELECT 1 FROM public.hoopfeed_tag_list_candidate('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000010')) THEN RAISE EXCEPTION 'Archived post returned'; END IF;
END $archive$;
RESET ROLE;
DELETE FROM public.feed_post_archives;
SET ROLE service_role;
DO $accepted$ BEGIN
 IF public.hoopfeed_tag_decide_candidate('00000000-0000-0000-0000-000000000010','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002','photo',2,'accept') IS DISTINCT FROM 'accepted' THEN RAISE EXCEPTION 'Pre-edit photo consent failed'; END IF;
END $accepted$;
RESET ROLE;
-- The provider overwrites an existing object without changing the post row.
UPDATE storage.objects SET version='v2',updated_at=clock_timestamp() WHERE bucket_id='feed-images' AND name='00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000103.jpg';
SET ROLE service_role;
DO $overwrite$
DECLARE a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002'; p uuid:='00000000-0000-0000-0000-000000000013';
BEGIN
 IF EXISTS(SELECT 1 FROM public.hoopfeed_tag_list_candidate(b,p)) THEN RAISE EXCEPTION 'Same-path storage overwrite disclosed'; END IF;
 IF public.hoopfeed_tag_decide_candidate(p,b,b,'photo',1,'accept') IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Overwritten object accepted'; END IF;
 IF public.hoopfeed_tag_create_candidate(p,a,b,'photo',1) IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Overwritten object retagged'; END IF;
END $overwrite$;
RESET ROLE;
-- Deletion and reupload at the same path must also change object identity.
DELETE FROM storage.objects WHERE bucket_id='hoopfeed-private-videos' AND name='00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000104.mp4';
INSERT INTO storage.objects(bucket_id,name,version,updated_at) VALUES ('hoopfeed-private-videos','00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000104.mp4','v1',clock_timestamp());
SET ROLE service_role;
DO $reupload$ BEGIN
 IF EXISTS(SELECT 1 FROM public.hoopfeed_tag_list_candidate('00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000011')) THEN RAISE EXCEPTION 'Recreated object disclosed'; END IF;
END $reupload$;
RESET ROLE;
-- Exercise ordinary feed updates without granting access to the tag table.
GRANT SELECT,UPDATE ON public.feed_posts TO authenticated;
SET ROLE authenticated;
DO $media$
DECLARE p uuid:='00000000-0000-0000-0000-000000000010'; v uuid:='00000000-0000-0000-0000-000000000011'; before_rev uuid; next_rev uuid;
BEGIN
 SELECT identity_tag_media_revision INTO before_rev FROM public.feed_posts WHERE id=p;
 UPDATE public.feed_posts SET identity_tag_media_revision=pg_catalog.gen_random_uuid() WHERE id=p;
 IF (SELECT identity_tag_media_revision FROM public.feed_posts WHERE id=p) IS DISTINCT FROM before_rev THEN RAISE EXCEPTION 'Caller forged media revision'; END IF;
 UPDATE public.feed_posts SET image_urls='["feed-images/00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000102.jpg","feed-images/00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000101.jpg"]'::jsonb WHERE id=p;
 SELECT identity_tag_media_revision INTO next_rev FROM public.feed_posts WHERE id=p;
 IF next_rev=before_rev THEN RAISE EXCEPTION 'Media reorder did not invalidate consent'; END IF;
 UPDATE public.feed_posts SET image_urls='["feed-images/00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000101.jpg","feed-images/00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000102.jpg"]'::jsonb,identity_tag_media_revision=before_rev WHERE id=p;
 IF (SELECT identity_tag_media_revision FROM public.feed_posts WHERE id=p) IN (before_rev,next_rev) THEN RAISE EXCEPTION 'Restoration resurrected revision'; END IF;
 UPDATE public.feed_posts SET video_url='hoopfeed-private-videos/00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000105.mp4' WHERE id=v;
 UPDATE public.feed_posts SET video_url='hoopfeed-private-videos/00000000-0000-0000-0000-000000000001/00000000-0000-0000-0000-000000000104.mp4' WHERE id=v;
END $media$;
RESET ROLE;
DELETE FROM public.feed_post_archives;
SET ROLE service_role;
DO $stale$
DECLARE a uuid:='00000000-0000-0000-0000-000000000001'; b uuid:='00000000-0000-0000-0000-000000000002'; p uuid:='00000000-0000-0000-0000-000000000010'; v uuid:='00000000-0000-0000-0000-000000000011';
BEGIN
 IF EXISTS(SELECT 1 FROM public.hoopfeed_tag_list_candidate(b,null) WHERE post_id IN(p,v)) THEN RAISE EXCEPTION 'Replaced attachments disclosed'; END IF;
 IF public.hoopfeed_tag_decide_candidate(p,b,b,'photo',2,'accept') IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Stale consent accepted'; END IF;
 IF public.hoopfeed_tag_create_candidate(p,a,b,'photo',2) IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Stale tag silently re-created'; END IF;
 IF public.hoopfeed_tag_decide_candidate(v,b,b,'video',0,'accept') IS DISTINCT FROM 'unavailable' THEN RAISE EXCEPTION 'Replaced video accepted'; END IF;
END $stale$;
RESET ROLE;
REVOKE SELECT,UPDATE ON public.feed_posts FROM authenticated;
UPDATE public.membership_entitlements SET access_status='expired' WHERE user_id='00000000-0000-0000-0000-000000000002';
SET ROLE service_role;
DO $membership$ BEGIN
 IF EXISTS(SELECT 1 FROM public.hoopfeed_tag_list_candidate('00000000-0000-0000-0000-000000000002',null)) THEN RAISE EXCEPTION 'Expired entitlement disclosure'; END IF;
 IF public.hoopfeed_tag_decide_candidate('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000002','00000000-0000-0000-0000-000000000002','video',0,'remove') IS DISTINCT FROM 'removed' THEN RAISE EXCEPTION 'Removal after membership loss failed'; END IF;
END $membership$;
RESET ROLE;
UPDATE public.membership_entitlements SET access_status='active';
UPDATE public.profiles SET username='candidate_author' WHERE id='00000000-0000-0000-0000-000000000002';
ALTER TABLE public.feed_posts ADD COLUMN body text;
SET ROLE service_role;
DO $collab$
DECLARE
 post uuid:='00000000-0000-0000-0000-000000000011';
 author uuid:='00000000-0000-0000-0000-000000000001';
 invitee uuid:='00000000-0000-0000-0000-000000000002';
 viewer uuid:='00000000-0000-0000-0000-000000000003';
BEGIN
 -- A distinct existing post keeps existing tag tests and moderation state intact.
 IF public.hoopfeed_tag_create_candidate(post,author,invitee,'collaboration',0)<>'pending' THEN RAISE EXCEPTION 'Co-author invitation failed'; END IF;
 IF EXISTS(SELECT FROM public.hoopfeed_collaborators_candidate(viewer,array[post])) THEN RAISE EXCEPTION 'Pending co-author exposed'; END IF;
 IF public.hoopfeed_tag_decide_candidate(post,author,invitee,'collaboration',0,'accept')<>'unavailable' THEN RAISE EXCEPTION 'Owner accepted own invitation'; END IF;
 IF public.hoopfeed_tag_decide_candidate(post,invitee,invitee,'collaboration',0,'accept')<>'accepted' THEN RAISE EXCEPTION 'Co-author consent failed'; END IF;
 IF NOT EXISTS(SELECT FROM public.hoopfeed_collaborators_candidate(viewer,array[post]) WHERE profile_id=invitee AND username='candidate_author') THEN RAISE EXCEPTION 'Accepted co-author missing'; END IF;
 IF public.hoopfeed_tag_decide_candidate(post,viewer,invitee,'collaboration',0,'remove')<>'unavailable' THEN RAISE EXCEPTION 'Unrelated viewer removed co-author'; END IF;
 UPDATE public.feed_posts SET body='New text requires consent' WHERE id=post;
 IF EXISTS(SELECT FROM public.hoopfeed_collaborators_candidate(viewer,array[post])) THEN RAISE EXCEPTION 'Changed post retained attribution'; END IF;
 IF public.hoopfeed_tag_decide_candidate(post,invitee,invitee,'collaboration',0,'remove')<>'removed' THEN RAISE EXCEPTION 'Co-author could not withdraw'; END IF;
 IF (SELECT author_id FROM public.feed_posts WHERE id=post)<>author THEN RAISE EXCEPTION 'Post ownership changed'; END IF;
END $collab$;
RESET ROLE;
\ir ../../docs/sql/build24-identity-tags-rollback.sql
DO $rollback$ BEGIN
 IF to_regclass('public.hoopfeed_identity_tags') IS NOT NULL OR to_regprocedure('public.hoopfeed_collaborators_candidate(uuid,uuid[])') IS NOT NULL OR to_regprocedure('public.hoopfeed_tag_pair_eligible(uuid,uuid)') IS NOT NULL OR to_regprocedure('public.hoopfeed_tag_create_candidate(uuid,uuid,uuid,text,integer)') IS NOT NULL OR to_regprocedure('public.hoopfeed_tag_decide_candidate(uuid,uuid,uuid,text,integer,text)') IS NOT NULL OR to_regprocedure('public.hoopfeed_tag_list_candidate(uuid,uuid)') IS NOT NULL OR to_regprocedure('public.hoopfeed_tag_storage_identity(public.feed_posts)') IS NOT NULL OR to_regprocedure('public.hoopfeed_tag_media_revision_guard()') IS NOT NULL OR EXISTS(SELECT 1 FROM pg_attribute WHERE attrelid='public.feed_posts'::regclass AND attname='identity_tag_media_revision' AND NOT attisdropped) OR EXISTS(SELECT 1 FROM pg_trigger WHERE tgrelid='public.feed_posts'::regclass AND tgname='zz_identity_tag_media_revision_guard') OR (SELECT count(*) FROM storage.objects)<>5 OR (SELECT count(*) FROM public.feed_posts)<>5 THEN RAISE EXCEPTION 'Rollback integrity failed'; END IF;
END $rollback$;
\echo 'PASS: isolated tag consent, authorization, duplicate, media, block, archive, membership and rollback'

-- Reuse the disposable profiles and posts to test private collections.
CREATE SCHEMA hoopcheck_security;
CREATE SCHEMA auth;
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$SELECT nullif(current_setting('fixture.uid',true),'')::uuid$$;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.mfa',true)='ok'$$;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT current_setting('fixture.active',true)='yes'$$;
CREATE FUNCTION public.can_use_unified_hoopfeed() RETURNS boolean LANGUAGE sql STABLE AS $$SELECT true$$;
GRANT USAGE ON SCHEMA auth,hoopcheck_security TO authenticated;
GRANT SELECT ON public.feed_posts,public.feed_post_archives TO authenticated;
CREATE TABLE public.feed_post_bookmarks(
 post_id uuid REFERENCES public.feed_posts ON DELETE CASCADE,
 user_id uuid REFERENCES public.profiles ON DELETE CASCADE,
 PRIMARY KEY(post_id,user_id)
);
INSERT INTO public.feed_post_bookmarks VALUES
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000001'),
 ('00000000-0000-0000-0000-000000000011','00000000-0000-0000-0000-000000000002');
\ir ../candidates/hoopfeed_bookmark_collections_review_only.sql
DO $collections$
DECLARE
 a uuid:='00000000-0000-0000-0000-000000000001';
 b uuid:='00000000-0000-0000-0000-000000000002';
 p uuid:='00000000-0000-0000-0000-000000000011';
 c uuid; d uuid;
BEGIN
 PERFORM set_config('fixture.active','yes',true);
 PERFORM set_config('fixture.mfa','ok',true);
 PERFORM set_config('fixture.uid',a::text,true);
 SET LOCAL ROLE authenticated;
 INSERT INTO public.feed_bookmark_collections(name) VALUES('Game notes') RETURNING id INTO c;
 INSERT INTO public.feed_bookmark_collection_items(collection_id,post_id) VALUES(c,p);
 BEGIN INSERT INTO public.feed_bookmark_collections(name) VALUES('game notes'); RAISE EXCEPTION 'Duplicate name accepted'; EXCEPTION WHEN unique_violation THEN NULL; END;
 PERFORM set_config('fixture.uid',b::text,true);
 IF EXISTS(SELECT FROM public.feed_bookmark_collections) OR EXISTS(SELECT FROM public.feed_bookmark_collection_items) THEN RAISE EXCEPTION 'Cross-owner read'; END IF;
 BEGIN INSERT INTO public.feed_bookmark_collection_items(collection_id,post_id) VALUES(c,p); RAISE EXCEPTION 'Cross-owner add'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 DELETE FROM public.feed_bookmark_collections WHERE id=c;
 IF FOUND THEN RAISE EXCEPTION 'Cross-owner delete'; END IF;
 INSERT INTO public.feed_bookmark_collections(name) VALUES('Game notes') RETURNING id INTO d;
 INSERT INTO public.feed_bookmark_collection_items(collection_id,post_id) VALUES(d,p);
 PERFORM set_config('fixture.mfa','no',true);
 IF EXISTS(SELECT FROM public.feed_bookmark_collections) THEN RAISE EXCEPTION 'Missing MFA read'; END IF;
 RESET ROLE;
 DELETE FROM public.feed_post_bookmarks WHERE post_id=p AND user_id=b;
 IF EXISTS(SELECT FROM public.feed_bookmark_collection_items WHERE collection_id=d) THEN RAISE EXCEPTION 'Unsave did not cascade'; END IF;
 PERFORM set_config('fixture.mfa','ok',true);
 PERFORM set_config('fixture.uid',a::text,true);
 SET LOCAL ROLE authenticated;
 UPDATE public.feed_bookmark_collections SET name='Finals' WHERE id=c;
 DELETE FROM public.feed_bookmark_collections WHERE id=c;
 IF EXISTS(SELECT FROM public.feed_bookmark_collection_items WHERE collection_id=c) THEN RAISE EXCEPTION 'Collection delete did not cascade'; END IF;
 RESET ROLE;
 IF NOT EXISTS(SELECT FROM public.feed_post_bookmarks WHERE post_id=p AND user_id=a) THEN RAISE EXCEPTION 'Collection delete erased bookmark'; END IF;
END $collections$;
\echo 'PASS: private collections, same-owner constraints, MFA and bookmark cascade'
