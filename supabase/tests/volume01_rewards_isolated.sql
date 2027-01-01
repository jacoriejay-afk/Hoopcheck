\set ON_ERROR_STOP on
-- Synthetic database only; never point this fixture at a hosted database.
DO $$ BEGIN IF current_database()<>'fixture' THEN RAISE EXCEPTION 'Fixture database required'; END IF; END $$;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE SCHEMA auth;
CREATE TABLE auth.users(id uuid PRIMARY KEY);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('fixture.owner',true),'')::uuid $$;
CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT jsonb_build_object('role','authenticated','is_anonymous',false) $$;
GRANT USAGE ON SCHEMA auth TO authenticated;
CREATE SCHEMA hoopcheck_security;
CREATE FUNCTION hoopcheck_security.mfa_satisfied() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE FUNCTION public.confirm_active_account_session() RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE SCHEMA hoopcheck_deletion_private;
CREATE TABLE hoopcheck_deletion_private.frozen_accounts(owner_id uuid PRIMARY KEY);
CREATE TABLE public.account_deletion_requests(user_id uuid,status text);
CREATE TABLE public.profiles(
 id uuid PRIMARY KEY REFERENCES auth.users ON DELETE CASCADE, account_type text,moderation_status text,agreed_to_terms boolean,
 avatar_url text,position text,free_agent boolean,current_team text,current_country text,favorite_leagues text,height text,bio text,hometown text,
 display_name text,nationality text,interests text,profile_visibility text
);
CREATE TABLE public.user_blocks(blocker_id uuid,blocked_id uuid);
CREATE FUNCTION public.get_public_player_profile(p_profile uuid) RETURNS TABLE(id uuid) LANGUAGE sql AS $$ SELECT p.id FROM public.profiles p WHERE p.id=p_profile AND p.profile_visibility='public' $$;
CREATE TABLE public.feed_posts(id uuid PRIMARY KEY,author_id uuid,status text,post_kind text,shared_post_id uuid,expires_at timestamptz,created_at timestamptz,image_url text,video_url text);
ALTER TABLE public.feed_posts ENABLE ROW LEVEL SECURITY;
CREATE SCHEMA hoopcheck_feed_publication;
CREATE TABLE hoopcheck_feed_publication.receipts(owner_id uuid,post_id uuid,digest text,created_at timestamptz);
CREATE SCHEMA hoopcheck_reel_submission_private;
CREATE TABLE hoopcheck_reel_submission_private.config(singleton boolean,enabled boolean,publication_enabled boolean);
CREATE TABLE hoopcheck_reel_submission_private.reviews(post_id uuid,decision text,revoked_at timestamptz,reviewer_id uuid,fence uuid,source_sha256 text,asset_id text,playback_id text,moderation_id text,decided_at timestamptz);
CREATE TABLE hoopcheck_reel_submission_private.work(post_id uuid,owner_id uuid,fence uuid,approved_sha256 text,asset_id text,playback_id text,moderation_id text);
CREATE FUNCTION hoopcheck_reel_submission_private.reviewable(uuid) RETURNS boolean LANGUAGE sql AS $$ SELECT true $$;
CREATE TABLE public.native2_arena_checkins(user_id uuid,status text,venue_id uuid,consent_recorded_at timestamptz,checked_in_at timestamptz);
\ir ../candidates/volume01_rewards_review_only.sql
-- Only the database operator can start or pause the season. A resume must
-- retain the original UTC start, and privacy approval is required.
DO $$ DECLARE d date; BEGIN
 BEGIN
  PERFORM hoopcheck_rewards.set_season_enabled(true);
  RAISE EXCEPTION 'Unreviewed season launched';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 UPDATE hoopcheck_rewards.config SET privacy_reviewed=true;
 d:=hoopcheck_rewards.set_season_enabled(true);
 IF d<>(clock_timestamp() AT TIME ZONE 'UTC')::date THEN RAISE EXCEPTION 'Incorrect launch date'; END IF;
 PERFORM hoopcheck_rewards.set_season_enabled(false);
 IF hoopcheck_rewards.set_season_enabled(true) IS DISTINCT FROM d THEN RAISE EXCEPTION 'Season reset on resume'; END IF;
 UPDATE hoopcheck_rewards.config SET enabled=false,privacy_reviewed=false,starts_on=NULL;
 IF has_function_privilege('authenticated','hoopcheck_rewards.set_season_enabled(boolean)','EXECUTE')
 OR has_function_privilege('service_role','hoopcheck_rewards.set_season_enabled(boolean)','EXECUTE')
 THEN RAISE EXCEPTION 'Season operator function exposed'; END IF;
END $$;
INSERT INTO auth.users VALUES ('11111111-1111-4111-8111-111111111111'),('22222222-2222-4222-8222-222222222222');
INSERT INTO public.profiles(id,account_type,moderation_status,agreed_to_terms,profile_visibility,display_name,bio,hometown,nationality,interests)
 VALUES ('11111111-1111-4111-8111-111111111111','fan','normal',true,'public','Test','Bio','Home','Country','Basketball'),
 ('22222222-2222-4222-8222-222222222222','player','normal',true,'public','Player','Bio','Home','Country',NULL);
SELECT set_config('fixture.owner','11111111-1111-4111-8111-111111111111',false);
SET ROLE authenticated;
DO $$ BEGIN
 IF public.volume01_rewards('status',NULL) IS NOT NULL THEN RAISE EXCEPTION 'Default must be held'; END IF;
 BEGIN INSERT INTO hoopcheck_rewards.ledger(owner_id,kind,source_key,points) VALUES(auth.uid(),'checkin','forged',500); RAISE EXCEPTION 'Direct write permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
UPDATE hoopcheck_rewards.config SET enabled=true,privacy_reviewed=true,starts_on=(clock_timestamp() AT TIME ZONE 'UTC')::date-6;
INSERT INTO hoopcheck_rewards.days(owner_id,day)
 SELECT '11111111-1111-4111-8111-111111111111',(clock_timestamp() AT TIME ZONE 'UTC')::date-n FROM generate_series(1,4) n;
INSERT INTO public.feed_posts(id,author_id,status,post_kind,created_at,image_url,expires_at) VALUES
 ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','11111111-1111-4111-8111-111111111111','approved','discussion',now(),NULL,NULL),
 ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','11111111-1111-4111-8111-111111111111','approved','discussion',now(),NULL,NULL),
 ('cccccccc-cccc-4ccc-8ccc-cccccccccccc','11111111-1111-4111-8111-111111111111','approved','story',now(),'private/photo',now()+interval '1 hour'),
 ('dddddddd-dddd-4ddd-8ddd-dddddddddddd','11111111-1111-4111-8111-111111111111','pending','discussion',now(),NULL,NULL);
INSERT INTO hoopcheck_feed_publication.receipts SELECT author_id,id,'digest',now() FROM public.feed_posts WHERE post_kind='discussion';
SET ROLE authenticated;
DO $$ DECLARE s jsonb; BEGIN
 s:=public.volume01_rewards('checkin',NULL);
 IF (s->>'points')::integer<>335 OR (s->>'streak')::integer<>5 OR (s->>'weekly')::integer<>5
 OR NOT(s->'unlocks' ? 'rookie') THEN RAISE EXCEPTION 'Bad grant or cap: %',s; END IF;
 IF (public.volume01_rewards('checkin',NULL)->>'points')::integer<>335 THEN RAISE EXCEPTION 'Duplicate checkin'; END IF;
 IF (public.volume01_rewards('sync',NULL)->>'points')::integer<>335 THEN RAISE EXCEPTION 'Duplicate sync'; END IF;
 BEGIN PERFORM public.volume01_rewards('redeem','premium-7'); RAISE EXCEPTION 'Held reward redeemed'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.volume01_rewards('redeem','gold-kit'); RAISE EXCEPTION 'Overdraft'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 BEGIN PERFORM public.volume01_rewards('badge','legend'); RAISE EXCEPTION 'Unowned badge selected'; EXCEPTION WHEN invalid_parameter_value THEN NULL; END;
 PERFORM public.volume01_rewards('badge','rookie');
 IF public.volume01_profile_display(auth.uid())->>'badge'<>'rookie' THEN RAISE EXCEPTION 'Badge missing'; END IF;
 PERFORM public.volume01_rewards('rank','on');
 IF (public.volume01_rewards('status',NULL)->>'rank')::integer<>1 THEN RAISE EXCEPTION 'Rank not assigned'; END IF;
 IF NOT(public.volume01_rewards('export',NULL)->'unlocks' @> '[{"reward_id":"rookie"}]'::jsonb) THEN RAISE EXCEPTION 'Export missing'; END IF;
END $$;
RESET ROLE;
INSERT INTO hoopcheck_rewards.ledger(owner_id,kind,source_key,points) VALUES
 ('11111111-1111-4111-8111-111111111111','milestone','fixture',500),
 ('22222222-2222-4222-8222-222222222222','milestone','fixture-a',500),
 ('22222222-2222-4222-8222-222222222222','milestone','fixture-b',500);
SET ROLE authenticated;
DO $$ DECLARE s jsonb; BEGIN
 s:=public.volume01_rewards('redeem','gold-kit');
 IF (s->>'points')::integer<>85 OR NOT(s->'unlocks' ? 'gold-kit') THEN RAISE EXCEPTION 'Redeem failed: %',s; END IF;
 IF (public.volume01_rewards('redeem','gold-kit')->>'points')::integer<>85 THEN RAISE EXCEPTION 'Redeem replay charged'; END IF;
 PERFORM public.volume01_rewards('style','gold-kit');
END $$;
RESET ROLE;
SELECT set_config('fixture.owner','22222222-2222-4222-8222-222222222222',false);
INSERT INTO hoopcheck_rewards.days(owner_id,day) VALUES('22222222-2222-4222-8222-222222222222',(clock_timestamp() AT TIME ZONE 'UTC')::date-2);
SET ROLE authenticated;
DO $$ DECLARE s jsonb; BEGIN
 s:=public.volume01_rewards('status',NULL);
 IF (s->>'points')::integer<>1000 OR s->>'badge' IS NOT NULL THEN RAISE EXCEPTION 'Owner leak'; END IF;
 PERFORM public.volume01_rewards('redeem','protection');
 PERFORM public.volume01_rewards('protect',NULL);
 s:=public.volume01_rewards('checkin',NULL);
 IF (s->>'streak')::integer<>2 OR (s->>'points')::integer<>10 OR (s->>'protectionAvailable')::boolean THEN RAISE EXCEPTION 'Bad protection: %',s; END IF;
 PERFORM public.volume01_rewards('protect',NULL);
 IF (public.volume01_rewards('status',NULL)->>'points')::integer<>10 THEN RAISE EXCEPTION 'Protection replay'; END IF;
 -- Create an actual subject preference row so all five owner tables are exercised.
 PERFORM public.volume01_rewards('rank','on');
 IF (public.volume01_rewards('export',NULL)->'preferences'->>'rank_opt_in')::boolean IS DISTINCT FROM true
 THEN RAISE EXCEPTION 'Reward preference missing from owner export'; END IF;
END $$;
RESET ROLE;
INSERT INTO hoopcheck_deletion_private.frozen_accounts VALUES('22222222-2222-4222-8222-222222222222');
SET ROLE authenticated;
DO $$ BEGIN
 BEGIN PERFORM public.volume01_rewards('sync',NULL); RAISE EXCEPTION 'Frozen writes permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN PERFORM public.volume01_rewards('export',NULL); RAISE EXCEPTION 'Frozen export permitted'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
-- Test only: prove the subject has data in every owned reward table before
-- deleting the fixture Auth row, then directly read back each table. Preserve
-- the unrelated owner's exact reward data; this is not live deletion-worker proof.
DO $$
DECLARE
 subject constant uuid := '22222222-2222-4222-8222-222222222222';
 survivor constant uuid := '11111111-1111-4111-8111-111111111111';
 survivor_before jsonb;
 deleted_rows bigint;
BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_rewards.ledger WHERE owner_id=subject)
 OR NOT EXISTS(SELECT FROM hoopcheck_rewards.days WHERE owner_id=subject)
 OR NOT EXISTS(SELECT FROM hoopcheck_rewards.unlocks WHERE owner_id=subject)
 OR NOT EXISTS(SELECT FROM hoopcheck_rewards.preferences WHERE owner_id=subject)
 OR NOT EXISTS(SELECT FROM hoopcheck_rewards.protection_used WHERE owner_id=subject)
 THEN RAISE EXCEPTION 'Subject reward privacy fixture incomplete'; END IF;
 survivor_before := hoopcheck_rewards.export_owned(survivor);
 IF jsonb_array_length(survivor_before->'ledger')=0
 OR jsonb_array_length(survivor_before->'days')=0
 OR jsonb_array_length(survivor_before->'unlocks')=0
 OR survivor_before->'preferences' IS NULL OR survivor_before->'preferences'='null'::jsonb
 THEN RAISE EXCEPTION 'Unrelated owner reward fixture incomplete'; END IF;
 DELETE FROM auth.users WHERE id=subject;
 GET DIAGNOSTICS deleted_rows = ROW_COUNT;
 IF deleted_rows<>1 OR EXISTS(SELECT FROM auth.users WHERE id=subject)
 THEN RAISE EXCEPTION 'Subject Auth deletion was not verified'; END IF;
 IF EXISTS(SELECT FROM hoopcheck_rewards.ledger WHERE owner_id=subject)
 OR EXISTS(SELECT FROM hoopcheck_rewards.days WHERE owner_id=subject)
 OR EXISTS(SELECT FROM hoopcheck_rewards.unlocks WHERE owner_id=subject)
 OR EXISTS(SELECT FROM hoopcheck_rewards.preferences WHERE owner_id=subject)
 OR EXISTS(SELECT FROM hoopcheck_rewards.protection_used WHERE owner_id=subject)
 THEN RAISE EXCEPTION 'Reward rows survived Auth deletion'; END IF;
 IF NOT EXISTS(SELECT FROM auth.users WHERE id=survivor)
 OR hoopcheck_rewards.export_owned(survivor) IS DISTINCT FROM survivor_before
 THEN RAISE EXCEPTION 'Unrelated owner reward data changed'; END IF;
END $$;
