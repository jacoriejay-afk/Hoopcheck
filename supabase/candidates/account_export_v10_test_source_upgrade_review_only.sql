-- REVIEW ONLY; Test source-relation shape parity for V10 export qualification.
-- No source data copied from Production; six new empty restricted fixture tables,
-- existing empty team_fanfeed_posts extended additively, with its PK, media guard,
-- and restrictive policy preserved. Not a broad migration or product-policy parity.
-- Require explicit Data Export exclusive handoff, independent review, and separate
-- exact installation authorization. Original worker and client gates stay OFF.
BEGIN;
SET LOCAL statement_timeout='20s';
SET LOCAL lock_timeout='2s';
SET LOCAL search_path=pg_catalog,public;
DO $project$ BEGIN
 IF current_user<>'postgres' OR current_database()<>'postgres'
 OR (SELECT system_identifier::text FROM pg_control_system()) IS DISTINCT FROM '7720368535670470033'
 THEN RAISE EXCEPTION 'Test project held'; END IF;
END $project$;
LOCK TABLE public.team_fanfeed_posts IN ACCESS EXCLUSIVE MODE NOWAIT;
LOCK TABLE hoopcheck_export_private.policy,hoopcheck_export_private.private_chat_v10_policy,
 hoopcheck_export_private.comment_v9_worker_policy,hoopcheck_export_private.comment_v9_release_policy,
 hoopcheck_export_private.jobs,hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_v9_qualification_private.permits,
 hoopcheck_deletion_private.worker_state,hoopcheck_deletion_private.worker_config IN SHARE MODE NOWAIT;
-- App Review settings are broker-owned. Preserve the ACL; check dormant state at both ends under the confirmed exclusive Test handoff.
LOCK TABLE hoopcheck_app_review_private.settings IN ACCESS SHARE MODE NOWAIT;
DO $upgrade_before$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one()') AND md5(prosrc)='99dc5c74a4d0500c5a6bdc5c7b8830fd' AND prosecdef IS TRUE AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.private_chat_v10_owned(text,uuid)') AND md5(prosrc)='8edc40baa949d48930b1cb6b2c98a9f0' AND prosecdef IS FALSE AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.owner_action(text,uuid,bigint)') AND md5(prosrc)='81485c8022914260ed76c429b8cd5af1' AND prosecdef IS TRUE AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('public.account_export_job(text,uuid,bigint)') AND md5(prosrc)='59e21dab6b802e7b2c3e4b581ac7fe40' AND prosecdef IS FALSE AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('public.account_export_job_v10(text,uuid,bigint,text)') AND md5(prosrc)='b65b34df85cefb6c6885b54dd1757bb1' AND prosecdef IS TRUE AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR to_regprocedure('hoopcheck_export_private.account_records_v10_owned(text,uuid)') IS NOT NULL
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='hoopcheck_export_private.private_chat_v10_policy'::regclass AND relrowsecurity AND NOT relforcerowsecurity AND relowner='postgres'::regrole AND relacl::text='{postgres=arwdDxtm/postgres}')
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state NOT IN('cancelled','expired','failed'))
 THEN RAISE EXCEPTION 'Exact existing V10 Test worker/admission held'; END IF;
END $upgrade_before$;
DO $entry$ BEGIN
 IF NOT EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.private_chat_v10_policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_worker_policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.comment_v9_release_policy WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT FROM hoopcheck_export_private.jobs WHERE state NOT IN('cancelled','expired','failed'))
 OR EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE state<>'sealed')
 OR NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state='released')
 OR EXISTS(SELECT FROM hoopcheck_deletion_private.worker_state WHERE lease_until>now())
 OR NOT EXISTS(SELECT FROM hoopcheck_deletion_private.worker_config WHERE singleton AND NOT worker_enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT FROM hoopcheck_app_review_private.apple_operations)
 OR EXISTS(SELECT FROM hoopcheck_app_review_qualification.permit)
 OR EXISTS(SELECT FROM public.team_fanfeed_posts)
 OR NOT EXISTS(SELECT FROM pg_class WHERE oid='public.team_fanfeed_posts'::regclass AND relowner='postgres'::regrole AND relrowsecurity AND NOT relforcerowsecurity AND relacl::text='{postgres=arwdDxtm/postgres}')
 OR (SELECT jsonb_agg(jsonb_build_array(column_name,udt_name,is_nullable,column_default) ORDER BY ordinal_position) FROM information_schema.columns WHERE table_schema='public' AND table_name='team_fanfeed_posts') IS DISTINCT FROM '[["id","uuid","NO",null],["image_url","text","YES",null]]'::jsonb
 OR NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.team_fanfeed_posts'::regclass AND contype='p' AND pg_get_constraintdef(oid)='PRIMARY KEY (id)')
 OR (SELECT count(*) FROM pg_constraint WHERE conrelid='public.team_fanfeed_posts'::regclass)<>1
 OR NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.team_fanfeed_posts'::regclass AND NOT tgisinternal AND tgname='team_fanfeed_media_guard_attachment' AND tgenabled='O' AND tgfoid='hoopcheck_feed_media_cleanup.guard_new_attachment()'::regprocedure)
 OR (SELECT count(*) FROM pg_trigger WHERE tgrelid='public.team_fanfeed_posts'::regclass AND NOT tgisinternal)<>1
 OR NOT EXISTS(SELECT FROM pg_policies WHERE schemaname='public' AND tablename='team_fanfeed_posts' AND policyname='hoopcheck_deletion_freeze' AND permissive='RESTRICTIVE' AND cmd='ALL' AND roles=ARRAY['authenticated'::name] AND qual='( SELECT hoopcheck_deletion_private.active_caller_session() AS active_caller_session)' AND with_check=qual)
 OR (SELECT count(*) FROM pg_policies WHERE schemaname='public' AND tablename='team_fanfeed_posts')<>1
 OR to_regclass('public.coach_team_requests') IS NOT NULL
 OR to_regclass('public.directory_team_requests') IS NOT NULL
 OR to_regclass('public.fan_connection_requests') IS NOT NULL
 OR to_regclass('public.game_winner_picks') IS NOT NULL
 OR to_regclass('public.player_team_affiliations') IS NOT NULL
 OR to_regclass('public.player_team_season_claims') IS NOT NULL
 THEN RAISE EXCEPTION 'Exact dark Test source parity preimage held'; END IF;
END $entry$;
CREATE TABLE public."coach_team_requests" (
 "id" uuid DEFAULT gen_random_uuid() NOT NULL,
 "user_id" uuid NOT NULL,
 "team_id" uuid NOT NULL,
 "requested_role" text,
 "note" text,
 "status" text DEFAULT 'pending'::text NOT NULL,
 "reviewer_id" uuid,
 "reviewer_note" text,
 "created_at" timestamp with time zone DEFAULT now() NOT NULL,
 "reviewed_at" timestamp with time zone,
 CONSTRAINT "coach_team_requests_pkey" PRIMARY KEY (id),
 CONSTRAINT "coach_team_requests_reviewer_id_fkey" FOREIGN KEY (reviewer_id) REFERENCES auth.users(id) ON DELETE SET NULL,
 CONSTRAINT "coach_team_requests_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text, 'cancelled'::text]))),
 CONSTRAINT "coach_team_requests_team_id_fkey" FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE,
 CONSTRAINT "coach_team_requests_user_id_fkey" FOREIGN KEY (user_id) REFERENCES public.profiles(id) ON DELETE CASCADE
);
ALTER TABLE public."coach_team_requests" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."coach_team_requests" FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX coach_team_requests_reviewer_id_idx ON public.coach_team_requests USING btree (reviewer_id);
CREATE INDEX idx_coach_team_requests_team ON public.coach_team_requests USING btree (team_id, status);
CREATE INDEX idx_coach_team_requests_user ON public.coach_team_requests USING btree (user_id, created_at DESC);
CREATE TABLE public."directory_team_requests" (
 "id" uuid DEFAULT gen_random_uuid() NOT NULL,
 "requester_id" uuid NOT NULL,
 "team_name" text NOT NULL,
 "country" text NOT NULL,
 "city" text,
 "league_name" text,
 "note" text,
 "status" text DEFAULT 'pending'::text NOT NULL,
 "reviewer_id" uuid,
 "reviewer_note" text,
 "created_at" timestamp with time zone DEFAULT now() NOT NULL,
 "reviewed_at" timestamp with time zone,
 CONSTRAINT "directory_team_requests_pkey" PRIMARY KEY (id),
 CONSTRAINT "directory_team_requests_requester_id_fkey" FOREIGN KEY (requester_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
 CONSTRAINT "directory_team_requests_reviewer_id_fkey" FOREIGN KEY (reviewer_id) REFERENCES auth.users(id) ON DELETE SET NULL,
 CONSTRAINT "directory_team_requests_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'rejected'::text])))
);
ALTER TABLE public."directory_team_requests" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."directory_team_requests" FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX directory_team_requests_requester_id_idx ON public.directory_team_requests USING btree (requester_id);
CREATE INDEX directory_team_requests_reviewer_id_idx ON public.directory_team_requests USING btree (reviewer_id);
CREATE INDEX idx_directory_team_requests_status ON public.directory_team_requests USING btree (status, created_at DESC);
CREATE TABLE public."fan_connection_requests" (
 "id" uuid DEFAULT gen_random_uuid() NOT NULL,
 "requester_id" uuid NOT NULL,
 "fan_id" uuid NOT NULL,
 "message" text,
 "status" text DEFAULT 'pending'::text NOT NULL,
 "responded_at" timestamp with time zone,
 "created_at" timestamp with time zone DEFAULT now() NOT NULL,
 CONSTRAINT "fan_connection_requests_check" CHECK ((requester_id <> fan_id)),
 CONSTRAINT "fan_connection_requests_fan_id_fkey" FOREIGN KEY (fan_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
 CONSTRAINT "fan_connection_requests_message_check" CHECK (((message IS NULL) OR (char_length(message) <= 500))),
 CONSTRAINT "fan_connection_requests_pkey" PRIMARY KEY (id),
 CONSTRAINT "fan_connection_requests_requester_id_fan_id_key" UNIQUE (requester_id, fan_id),
 CONSTRAINT "fan_connection_requests_requester_id_fkey" FOREIGN KEY (requester_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
 CONSTRAINT "fan_connection_requests_status_check" CHECK ((status = ANY (ARRAY['pending'::text, 'accepted'::text, 'rejected'::text])))
);
ALTER TABLE public."fan_connection_requests" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."fan_connection_requests" FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX fan_connection_requests_fan_idx ON public.fan_connection_requests USING btree (fan_id, status);
CREATE INDEX fan_connection_requests_requester_idx ON public.fan_connection_requests USING btree (requester_id, status);
CREATE TABLE public."game_winner_picks" (
 "id" uuid DEFAULT gen_random_uuid() NOT NULL,
 "game_id" uuid NOT NULL,
 "user_id" uuid NOT NULL,
 "picked_team_id" uuid NOT NULL,
 "created_at" timestamp with time zone DEFAULT now() NOT NULL,
 "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
 CONSTRAINT "game_winner_picks_game_id_fkey" FOREIGN KEY (game_id) REFERENCES public.fan_live_games(id) ON DELETE CASCADE,
 CONSTRAINT "game_winner_picks_game_id_user_id_key" UNIQUE (game_id, user_id),
 CONSTRAINT "game_winner_picks_pkey" PRIMARY KEY (id),
 CONSTRAINT "game_winner_picks_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);
ALTER TABLE public."game_winner_picks" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."game_winner_picks" FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX game_winner_picks_game_idx ON public.game_winner_picks USING btree (game_id);
CREATE INDEX game_winner_picks_user_idx ON public.game_winner_picks USING btree (user_id);
CREATE TABLE public."player_team_affiliations" (
 "id" uuid DEFAULT gen_random_uuid() NOT NULL,
 "user_id" uuid NOT NULL,
 "team_id" uuid NOT NULL,
 "relationship" text NOT NULL,
 "start_date" date,
 "end_date" date,
 "verified" boolean DEFAULT false NOT NULL,
 "evidence_url" text,
 "created_at" timestamp with time zone DEFAULT now() NOT NULL,
 CONSTRAINT "player_team_affiliations_pkey" PRIMARY KEY (id),
 CONSTRAINT "player_team_affiliations_relationship_check" CHECK ((relationship = ANY (ARRAY['current'::text, 'former'::text]))),
 CONSTRAINT "player_team_affiliations_team_id_fkey" FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE,
 CONSTRAINT "player_team_affiliations_user_id_fkey" FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE,
 CONSTRAINT "player_team_affiliations_user_id_team_id_key" UNIQUE (user_id, team_id)
);
ALTER TABLE public."player_team_affiliations" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."player_team_affiliations" FROM PUBLIC,anon,authenticated,service_role;
CREATE INDEX idx_player_team_affiliations_team_id ON public.player_team_affiliations USING btree (team_id);
CREATE INDEX idx_player_team_affiliations_user_team ON public.player_team_affiliations USING btree (user_id, team_id);
CREATE TABLE public."player_team_season_claims" (
 "id" uuid DEFAULT gen_random_uuid() NOT NULL,
 "player_id" uuid NOT NULL,
 "team_id" uuid,
 "womens_team_id" uuid,
 "season_start_year" smallint NOT NULL,
 "season_end_year" smallint NOT NULL,
 "start_date" date,
 "end_date" date,
 "verification_status" text DEFAULT 'pending'::text NOT NULL,
 "created_at" timestamp with time zone DEFAULT now() NOT NULL,
 CONSTRAINT "player_team_season_claims_check" CHECK ((num_nonnulls(team_id, womens_team_id) = 1)),
 CONSTRAINT "player_team_season_claims_check1" CHECK (((season_end_year = season_start_year) OR (season_end_year = (season_start_year + 1)))),
 CONSTRAINT "player_team_season_claims_check2" CHECK (((start_date IS NULL) OR ((EXTRACT(year FROM start_date) >= (season_start_year)::numeric) AND (EXTRACT(year FROM start_date) <= (season_end_year)::numeric)))),
 CONSTRAINT "player_team_season_claims_check3" CHECK (((end_date IS NULL) OR ((EXTRACT(year FROM end_date) >= (season_start_year)::numeric) AND (EXTRACT(year FROM end_date) <= (season_end_year)::numeric)))),
 CONSTRAINT "player_team_season_claims_check4" CHECK (((start_date IS NULL) OR (end_date IS NULL) OR (start_date <= end_date))),
 CONSTRAINT "player_team_season_claims_pkey" PRIMARY KEY (id),
 CONSTRAINT "player_team_season_claims_player_id_fkey" FOREIGN KEY (player_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
 CONSTRAINT "player_team_season_claims_season_start_year_check" CHECK (((season_start_year >= 1900) AND (season_start_year <= 2200))),
 CONSTRAINT "player_team_season_claims_team_id_fkey" FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE RESTRICT,
 CONSTRAINT "player_team_season_claims_verification_status_check" CHECK ((verification_status = ANY (ARRAY['pending'::text, 'verified'::text, 'rejected'::text, 'revoked'::text]))),
 CONSTRAINT "player_team_season_claims_womens_team_id_fkey" FOREIGN KEY (womens_team_id) REFERENCES public.womens_teams(id) ON DELETE RESTRICT
);
ALTER TABLE public."player_team_season_claims" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public."player_team_season_claims" FROM PUBLIC,anon,authenticated,service_role;
CREATE UNIQUE INDEX player_season_claim_team_unique ON public.player_team_season_claims USING btree (player_id, team_id, season_start_year, season_end_year) WHERE (team_id IS NOT NULL);
CREATE UNIQUE INDEX player_season_claim_womens_team_unique ON public.player_team_season_claims USING btree (player_id, womens_team_id, season_start_year, season_end_year) WHERE (womens_team_id IS NOT NULL);
ALTER TABLE public."team_fanfeed_posts" ALTER COLUMN id SET DEFAULT gen_random_uuid(),
 ADD COLUMN "team_id" uuid NOT NULL,
 ADD COLUMN "author_id" uuid NOT NULL,
 ADD COLUMN "body" text NOT NULL,
 ADD COLUMN "status" text DEFAULT 'published'::text NOT NULL,
 ADD COLUMN "created_at" timestamp with time zone DEFAULT now() NOT NULL,
 ADD COLUMN "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
 ADD CONSTRAINT "team_fanfeed_posts_author_id_fkey" FOREIGN KEY (author_id) REFERENCES public.profiles(id) ON DELETE CASCADE,
 ADD CONSTRAINT "team_fanfeed_posts_body_check" CHECK (((char_length(TRIM(BOTH FROM body)) >= 1) AND (char_length(TRIM(BOTH FROM body)) <= 1000))),
 ADD CONSTRAINT "team_fanfeed_posts_status_check" CHECK ((status = ANY (ARRAY['published'::text, 'removed'::text]))),
 ADD CONSTRAINT "team_fanfeed_posts_team_id_fkey" FOREIGN KEY (team_id) REFERENCES public.teams(id) ON DELETE CASCADE;
CREATE INDEX team_fanfeed_posts_team_created_idx ON public.team_fanfeed_posts USING btree (team_id, created_at DESC) WHERE (status = 'published'::text);
DO $post$ BEGIN
 IF EXISTS(SELECT FROM (VALUES ('public.coach_team_requests'),('public.directory_team_requests'),('public.fan_connection_requests'),('public.game_winner_picks'),('public.player_team_affiliations'),('public.player_team_season_claims'),('public.team_fanfeed_posts')) v(rel)
 WHERE NOT EXISTS(SELECT FROM pg_class c WHERE oid=to_regclass(v.rel) AND relowner='postgres'::regrole AND relrowsecurity AND NOT relforcerowsecurity AND NOT has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') AND NOT has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE') AND NOT has_table_privilege('service_role',c.oid,'SELECT,INSERT,UPDATE,DELETE')))
 THEN RAISE EXCEPTION 'Restricted export fixture relation held'; END IF;
 IF NOT EXISTS(SELECT FROM pg_trigger WHERE tgrelid='public.team_fanfeed_posts'::regclass AND tgname='team_fanfeed_media_guard_attachment' AND tgenabled='O') THEN RAISE EXCEPTION 'Existing media guard missing'; END IF;
END $post$;
DO $shape$ BEGIN
 IF (SELECT jsonb_agg(jsonb_build_array(column_name,udt_name,is_nullable,column_default) ORDER BY column_name COLLATE "C") FROM information_schema.columns WHERE table_schema='public' AND table_name='coach_team_requests') IS DISTINCT FROM '[["created_at","timestamptz","NO","now()"],["id","uuid","NO","gen_random_uuid()"],["note","text","YES",null],["requested_role","text","YES",null],["reviewed_at","timestamptz","YES",null],["reviewer_id","uuid","YES",null],["reviewer_note","text","YES",null],["status","text","NO","''pending''::text"],["team_id","uuid","NO",null],["user_id","uuid","NO",null]]'::jsonb
 OR (SELECT jsonb_agg(jsonb_build_array(conname,pg_get_constraintdef(oid)) ORDER BY conname COLLATE "C") FROM pg_constraint WHERE conrelid='public.coach_team_requests'::regclass) IS DISTINCT FROM '[["coach_team_requests_pkey","PRIMARY KEY (id)"],["coach_team_requests_reviewer_id_fkey","FOREIGN KEY (reviewer_id) REFERENCES auth.users(id) ON DELETE SET NULL"],["coach_team_requests_status_check","CHECK ((status = ANY (ARRAY[''pending''::text, ''approved''::text, ''rejected''::text, ''cancelled''::text])))"],["coach_team_requests_team_id_fkey","FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE"],["coach_team_requests_user_id_fkey","FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE"]]'::jsonb
 OR EXISTS(SELECT FROM public."coach_team_requests") THEN RAISE EXCEPTION 'Source relation parity held: coach_team_requests'; END IF;
 IF (SELECT jsonb_agg(jsonb_build_array(column_name,udt_name,is_nullable,column_default) ORDER BY column_name COLLATE "C") FROM information_schema.columns WHERE table_schema='public' AND table_name='directory_team_requests') IS DISTINCT FROM '[["city","text","YES",null],["country","text","NO",null],["created_at","timestamptz","NO","now()"],["id","uuid","NO","gen_random_uuid()"],["league_name","text","YES",null],["note","text","YES",null],["requester_id","uuid","NO",null],["reviewed_at","timestamptz","YES",null],["reviewer_id","uuid","YES",null],["reviewer_note","text","YES",null],["status","text","NO","''pending''::text"],["team_name","text","NO",null]]'::jsonb
 OR (SELECT jsonb_agg(jsonb_build_array(conname,pg_get_constraintdef(oid)) ORDER BY conname COLLATE "C") FROM pg_constraint WHERE conrelid='public.directory_team_requests'::regclass) IS DISTINCT FROM '[["directory_team_requests_pkey","PRIMARY KEY (id)"],["directory_team_requests_requester_id_fkey","FOREIGN KEY (requester_id) REFERENCES profiles(id) ON DELETE CASCADE"],["directory_team_requests_reviewer_id_fkey","FOREIGN KEY (reviewer_id) REFERENCES auth.users(id) ON DELETE SET NULL"],["directory_team_requests_status_check","CHECK ((status = ANY (ARRAY[''pending''::text, ''approved''::text, ''rejected''::text])))"]]'::jsonb
 OR EXISTS(SELECT FROM public."directory_team_requests") THEN RAISE EXCEPTION 'Source relation parity held: directory_team_requests'; END IF;
 IF (SELECT jsonb_agg(jsonb_build_array(column_name,udt_name,is_nullable,column_default) ORDER BY column_name COLLATE "C") FROM information_schema.columns WHERE table_schema='public' AND table_name='fan_connection_requests') IS DISTINCT FROM '[["created_at","timestamptz","NO","now()"],["fan_id","uuid","NO",null],["id","uuid","NO","gen_random_uuid()"],["message","text","YES",null],["requester_id","uuid","NO",null],["responded_at","timestamptz","YES",null],["status","text","NO","''pending''::text"]]'::jsonb
 OR (SELECT jsonb_agg(jsonb_build_array(conname,pg_get_constraintdef(oid)) ORDER BY conname COLLATE "C") FROM pg_constraint WHERE conrelid='public.fan_connection_requests'::regclass) IS DISTINCT FROM '[["fan_connection_requests_check","CHECK ((requester_id <> fan_id))"],["fan_connection_requests_fan_id_fkey","FOREIGN KEY (fan_id) REFERENCES profiles(id) ON DELETE CASCADE"],["fan_connection_requests_message_check","CHECK (((message IS NULL) OR (char_length(message) <= 500)))"],["fan_connection_requests_pkey","PRIMARY KEY (id)"],["fan_connection_requests_requester_id_fan_id_key","UNIQUE (requester_id, fan_id)"],["fan_connection_requests_requester_id_fkey","FOREIGN KEY (requester_id) REFERENCES profiles(id) ON DELETE CASCADE"],["fan_connection_requests_status_check","CHECK ((status = ANY (ARRAY[''pending''::text, ''accepted''::text, ''rejected''::text])))"]]'::jsonb
 OR EXISTS(SELECT FROM public."fan_connection_requests") THEN RAISE EXCEPTION 'Source relation parity held: fan_connection_requests'; END IF;
 IF (SELECT jsonb_agg(jsonb_build_array(column_name,udt_name,is_nullable,column_default) ORDER BY column_name COLLATE "C") FROM information_schema.columns WHERE table_schema='public' AND table_name='game_winner_picks') IS DISTINCT FROM '[["created_at","timestamptz","NO","now()"],["game_id","uuid","NO",null],["id","uuid","NO","gen_random_uuid()"],["picked_team_id","uuid","NO",null],["updated_at","timestamptz","NO","now()"],["user_id","uuid","NO",null]]'::jsonb
 OR (SELECT jsonb_agg(jsonb_build_array(conname,pg_get_constraintdef(oid)) ORDER BY conname COLLATE "C") FROM pg_constraint WHERE conrelid='public.game_winner_picks'::regclass) IS DISTINCT FROM '[["game_winner_picks_game_id_fkey","FOREIGN KEY (game_id) REFERENCES fan_live_games(id) ON DELETE CASCADE"],["game_winner_picks_game_id_user_id_key","UNIQUE (game_id, user_id)"],["game_winner_picks_pkey","PRIMARY KEY (id)"],["game_winner_picks_user_id_fkey","FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE"]]'::jsonb
 OR EXISTS(SELECT FROM public."game_winner_picks") THEN RAISE EXCEPTION 'Source relation parity held: game_winner_picks'; END IF;
 IF (SELECT jsonb_agg(jsonb_build_array(column_name,udt_name,is_nullable,column_default) ORDER BY column_name COLLATE "C") FROM information_schema.columns WHERE table_schema='public' AND table_name='player_team_affiliations') IS DISTINCT FROM '[["created_at","timestamptz","NO","now()"],["end_date","date","YES",null],["evidence_url","text","YES",null],["id","uuid","NO","gen_random_uuid()"],["relationship","text","NO",null],["start_date","date","YES",null],["team_id","uuid","NO",null],["user_id","uuid","NO",null],["verified","bool","NO","false"]]'::jsonb
 OR (SELECT jsonb_agg(jsonb_build_array(conname,pg_get_constraintdef(oid)) ORDER BY conname COLLATE "C") FROM pg_constraint WHERE conrelid='public.player_team_affiliations'::regclass) IS DISTINCT FROM '[["player_team_affiliations_pkey","PRIMARY KEY (id)"],["player_team_affiliations_relationship_check","CHECK ((relationship = ANY (ARRAY[''current''::text, ''former''::text])))"],["player_team_affiliations_team_id_fkey","FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE"],["player_team_affiliations_user_id_fkey","FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE"],["player_team_affiliations_user_id_team_id_key","UNIQUE (user_id, team_id)"]]'::jsonb
 OR EXISTS(SELECT FROM public."player_team_affiliations") THEN RAISE EXCEPTION 'Source relation parity held: player_team_affiliations'; END IF;
 IF (SELECT jsonb_agg(jsonb_build_array(column_name,udt_name,is_nullable,column_default) ORDER BY column_name COLLATE "C") FROM information_schema.columns WHERE table_schema='public' AND table_name='player_team_season_claims') IS DISTINCT FROM '[["created_at","timestamptz","NO","now()"],["end_date","date","YES",null],["id","uuid","NO","gen_random_uuid()"],["player_id","uuid","NO",null],["season_end_year","int2","NO",null],["season_start_year","int2","NO",null],["start_date","date","YES",null],["team_id","uuid","YES",null],["verification_status","text","NO","''pending''::text"],["womens_team_id","uuid","YES",null]]'::jsonb
 OR (SELECT jsonb_agg(jsonb_build_array(conname,pg_get_constraintdef(oid)) ORDER BY conname COLLATE "C") FROM pg_constraint WHERE conrelid='public.player_team_season_claims'::regclass) IS DISTINCT FROM '[["player_team_season_claims_check","CHECK ((num_nonnulls(team_id, womens_team_id) = 1))"],["player_team_season_claims_check1","CHECK (((season_end_year = season_start_year) OR (season_end_year = (season_start_year + 1))))"],["player_team_season_claims_check2","CHECK (((start_date IS NULL) OR ((EXTRACT(year FROM start_date) >= (season_start_year)::numeric) AND (EXTRACT(year FROM start_date) <= (season_end_year)::numeric))))"],["player_team_season_claims_check3","CHECK (((end_date IS NULL) OR ((EXTRACT(year FROM end_date) >= (season_start_year)::numeric) AND (EXTRACT(year FROM end_date) <= (season_end_year)::numeric))))"],["player_team_season_claims_check4","CHECK (((start_date IS NULL) OR (end_date IS NULL) OR (start_date <= end_date)))"],["player_team_season_claims_pkey","PRIMARY KEY (id)"],["player_team_season_claims_player_id_fkey","FOREIGN KEY (player_id) REFERENCES profiles(id) ON DELETE CASCADE"],["player_team_season_claims_season_start_year_check","CHECK (((season_start_year >= 1900) AND (season_start_year <= 2200)))"],["player_team_season_claims_team_id_fkey","FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE RESTRICT"],["player_team_season_claims_verification_status_check","CHECK ((verification_status = ANY (ARRAY[''pending''::text, ''verified''::text, ''rejected''::text, ''revoked''::text])))"],["player_team_season_claims_womens_team_id_fkey","FOREIGN KEY (womens_team_id) REFERENCES womens_teams(id) ON DELETE RESTRICT"]]'::jsonb
 OR EXISTS(SELECT FROM public."player_team_season_claims") THEN RAISE EXCEPTION 'Source relation parity held: player_team_season_claims'; END IF;
 IF (SELECT jsonb_agg(jsonb_build_array(column_name,udt_name,is_nullable,column_default) ORDER BY column_name COLLATE "C") FROM information_schema.columns WHERE table_schema='public' AND table_name='team_fanfeed_posts') IS DISTINCT FROM '[["author_id","uuid","NO",null],["body","text","NO",null],["created_at","timestamptz","NO","now()"],["id","uuid","NO","gen_random_uuid()"],["image_url","text","YES",null],["status","text","NO","''published''::text"],["team_id","uuid","NO",null],["updated_at","timestamptz","NO","now()"]]'::jsonb
 OR (SELECT jsonb_agg(jsonb_build_array(conname,pg_get_constraintdef(oid)) ORDER BY conname COLLATE "C") FROM pg_constraint WHERE conrelid='public.team_fanfeed_posts'::regclass) IS DISTINCT FROM '[["team_fanfeed_posts_author_id_fkey","FOREIGN KEY (author_id) REFERENCES profiles(id) ON DELETE CASCADE"],["team_fanfeed_posts_body_check","CHECK (((char_length(TRIM(BOTH FROM body)) >= 1) AND (char_length(TRIM(BOTH FROM body)) <= 1000)))"],["team_fanfeed_posts_pkey","PRIMARY KEY (id)"],["team_fanfeed_posts_status_check","CHECK ((status = ANY (ARRAY[''published''::text, ''removed''::text])))"],["team_fanfeed_posts_team_id_fkey","FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE"]]'::jsonb
 OR EXISTS(SELECT FROM public."team_fanfeed_posts") THEN RAISE EXCEPTION 'Source relation parity held: team_fanfeed_posts'; END IF;
END $shape$;
-- REVIEW ONLY. Stage a cumulative private-chat record projection on the exact
-- installed V5 worker baseline. Does not enable a scope, change flags or read
-- media bytes. Existing V5 jobs retain their original projection.
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='20s';
LOCK TABLE hoopcheck_export_private.policy IN ACCESS EXCLUSIVE MODE;
DO $guard$
DECLARE fenced_test boolean:=false;
BEGIN
 -- A disabled empty Test baseline is staged only behind the released Test fence.
 IF to_regclass('hoopcheck_v9_qualification_private.scheduler_fence') IS NOT NULL
 OR to_regclass('hoopcheck_v9_qualification_private.permits') IS NOT NULL THEN
  IF to_regclass('hoopcheck_v9_qualification_private.scheduler_fence') IS NULL
  OR to_regclass('hoopcheck_v9_qualification_private.permits') IS NULL THEN
   RAISE EXCEPTION 'Private chat export Test fence incomplete';
  END IF;
  EXECUTE 'SELECT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state=''released'') AND NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE state<>''sealed'')'
   INTO fenced_test;
 END IF;
 IF NOT EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND
   (NOT enabled AND scope_version='owned-records-v5-comment-checks' AND fenced_test AND max_rows=1000 AND download_ttl=interval '7 days' AND max_attempts=3 AND retry_delay=interval '1 hour' AND request_interval=interval '24 hours'))
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one()')
 AND md5(prosrc) IN ('10995aee34cf78b7f7f7628e61d7ccd6','c696c55083880fb5dd8779140c7ecee8','99dc5c74a4d0500c5a6bdc5c7b8830fd')
 AND prosecdef AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'])
 OR to_regprocedure('hoop_dm_private.export_owned(text,uuid)') IS NULL
 OR to_regclass('hoop_dm_private.message_attachments') IS NULL
 OR to_regprocedure('hoopcheck_export_private.group_chat_owned(text,uuid)') IS NULL
 OR to_regprocedure('hoopcheck_export_private.chat_attachments_owned(text,uuid)') IS NULL
 THEN RAISE EXCEPTION 'Private chat export baseline changed'; END IF;
 -- Existing disabled V5 policy is already staged; leave its exact row unchanged.
END $guard$;
-- Owner-scoped account records added by V10. The account owner is supplied only
-- by the verified job claim. Shared content, provider identifiers, raw storage
-- paths, credentials and original media bytes are never projected here.
CREATE OR REPLACE FUNCTION hoopcheck_export_private.account_records_v10_owned(p_scope text,p_owner uuid)
RETURNS TABLE(section text,payload jsonb) LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $account_records$
DECLARE reward_sources integer;
BEGIN
 IF p_scope IS DISTINCT FROM 'owned-records-v10-private-chat' THEN RETURN; END IF;
 IF p_owner IS NULL OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=p_owner)
 THEN RAISE EXCEPTION 'Export owner unavailable' USING ERRCODE='42501'; END IF;

 RETURN QUERY
 SELECT 'account_contact'::text,to_jsonb(r) FROM (
  SELECT id,email,phone,created_at,email_confirmed_at,phone_confirmed_at FROM auth.users WHERE id=p_owner
 ) r
 UNION ALL
 SELECT 'profile_notification_settings'::text,to_jsonb(r) FROM (
  SELECT notification_preferences FROM public.profiles WHERE id=p_owner
 ) r
 UNION ALL
 SELECT 'account_preferences'::text,to_jsonb(r) FROM (
  SELECT language,notifications_enabled,reduced_motion,theme,updated_at FROM public.user_preferences WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'profile_account_fields'::text,to_jsonb(r) FROM (
  SELECT is_adult,position,player_verified,profile_claimed,claimed_at,professional_experience,
   interests,favorite_leagues,favorite_teams,experience_summary,basketball_type,display_name_changed_at,
   selected_team_id,selected_team_verified,selected_womens_team_id,identity_verification_status,
   coach_profile_id,coach_verified,coach_verified_at,experience_goal,research_preferences,
   current_country_public,preferred_basketball_side
  FROM public.profiles WHERE id=p_owner
 ) r
 UNION ALL
 SELECT 'profile_media_metadata'::text,jsonb_build_object('avatar_present',p.avatar_url IS NOT NULL)
 FROM public.profiles p WHERE p.id=p_owner
 UNION ALL
 SELECT 'fan_checks'::text,to_jsonb(r) FROM (
  SELECT post_id,created_at FROM public.fan_feed_checks WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'fan_likes'::text,to_jsonb(r) FROM (
  SELECT post_id,created_at FROM public.fan_feed_likes WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'review_likes'::text,to_jsonb(r) FROM (
  SELECT review_id,created_at FROM public.review_likes WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'feed_archives'::text,to_jsonb(r) FROM (
  SELECT post_id,created_at FROM public.feed_post_archives WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'fan_feed_archives'::text,to_jsonb(r) FROM (
  SELECT post_id,created_at FROM public.fan_feed_archives WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'display_name_changes'::text,to_jsonb(r) FROM (
  SELECT changed_at FROM public.display_name_changes WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'user_watchlists'::text,to_jsonb(r) FROM (
  SELECT target_type,target_id,notify,follow,alert_reviews,alert_ratings,alert_updates,muted,
   alert_trust_score,alert_roster_spots,alert_pay_warning,created_at
  FROM public.user_watchlists WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'fan_live_game_reminders'::text,to_jsonb(r) FROM (
  SELECT game_id,created_at,notified_at FROM public.fan_live_game_reminders WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'fan_live_chat_controls'::text,to_jsonb(r) FROM (
  SELECT target_user_id,is_blocked,is_muted,updated_at FROM public.fan_live_chat_user_controls WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'user_blocks'::text,to_jsonb(r) FROM (
  SELECT blocked_id,created_at FROM public.user_blocks WHERE blocker_id=p_owner
 ) r
 UNION ALL
 SELECT 'private_chat_settings'::text,to_jsonb(r) FROM (
  SELECT who_can_message,presence_visible,typing_visible,read_receipts,updated_at
  FROM hoop_dm_private.privacy_settings WHERE member_id=p_owner
 ) r
 UNION ALL
 SELECT 'private_chat_thread_settings'::text,to_jsonb(r) FROM (
  SELECT conversation_id,pinned_at,pin_rank,muted,archived,hidden_at,declined_at
  FROM hoop_dm_private.participant_state WHERE member_id=p_owner
 ) r
 UNION ALL
 SELECT 'story_checks'::text,to_jsonb(r) FROM (
  SELECT post_id FROM private.story_checks WHERE viewer_id=p_owner
 ) r
 UNION ALL
 SELECT 'story_reactions'::text,to_jsonb(r) FROM (
  SELECT post_id,reaction FROM private.story_reactions WHERE viewer_id=p_owner
 ) r
 UNION ALL
 SELECT 'travel_preferences'::text,to_jsonb(r) FROM (
  SELECT enabled,country_code,selection_mode,updated_at
  FROM public.native2_travel_preferences WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'billing_membership_sources'::text,to_jsonb(r) FROM (
  SELECT plan,status,access_status,current_period_end,cancel_at_period_end,billing_interval,provider
  FROM public.membership_sources WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'google_play_memberships'::text,to_jsonb(r) FROM (
  SELECT product_id,plan,status,current_period_end,cancel_at_period_end,billing_interval,verified_at,updated_at
  FROM public.play_memberships WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'support_requests'::text,to_jsonb(r) FROM (
  SELECT id,subject,body,status,created_at FROM public.support_requests WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'sponsor_inquiries'::text,to_jsonb(r) FROM (
  SELECT id,type,message,created_at,status FROM public.sponsor_inquiries WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'privacy_request_details'::text,to_jsonb(r) FROM (
  SELECT id,details FROM public.privacy_requests WHERE requester_id=p_owner
 ) r
 UNION ALL
 SELECT 'profile_claim_requests'::text,to_jsonb(r) FROM (
  SELECT id,entity_type,entity_id,organization_email,verification_method,status,created_at,reviewed_at
  FROM public.profile_claim_requests WHERE requester_id=p_owner
 ) r
 UNION ALL
 SELECT 'player_verification_requests'::text,to_jsonb(r) FROM (
  SELECT id,current_team,current_country,league,note,status,created_at,reviewed_at,team_id,womens_team_id
  FROM public.player_verification_requests WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'team_fan_group_join_requests'::text,to_jsonb(r) FROM (
  SELECT team_id,status,created_at,reviewed_at FROM public.team_fan_group_join_requests WHERE user_id=p_owner
 ) r
 UNION ALL
 SELECT 'owned_highlight_metadata'::text,to_jsonb(r) FROM (
  SELECT id,status,watermark_applied,end_card_applied,created_at
  FROM public.native2_highlight_assets WHERE owner_id=p_owner
 ) r
 UNION ALL
 SELECT 'owned_story_upload_metadata'::text,to_jsonb(r) FROM (
  SELECT content_type,size_bytes,declared_duration_ms,state,created_at,uploaded_at
  FROM public.hoop_story_video_jobs WHERE owner_id=p_owner
 ) r
 UNION ALL
 SELECT 'owned_verification_media_metadata'::text,to_jsonb(r) FROM (
  SELECT created_at,expires_at FROM public.native2_verification_video_assets WHERE owner_id=p_owner
 ) r
 UNION ALL
 SELECT 'player_post_details'::text,to_jsonb(r) FROM (
  SELECT id,topic_tag,game_day_team,game_day_opponent,game_day_score_for,game_day_score_against,
   shared_post_id,club_id,womens_club_id,league_id,womens_league_id,is_pinned,pinned_at,
   community_pinned_at,community_visible
  FROM public.feed_posts WHERE author_id=p_owner
 ) r
 UNION ALL
 SELECT 'player_post_media_metadata'::text,jsonb_build_object(
  'post_id',p.id,
  'image_count',CASE WHEN jsonb_typeof(p.image_urls)='array' THEN jsonb_array_length(p.image_urls)
                     WHEN p.image_url IS NOT NULL THEN 1 ELSE 0 END,
  'video_present',p.video_url IS NOT NULL)
 FROM public.feed_posts p WHERE p.author_id=p_owner
 UNION ALL
 SELECT 'fan_post_media_metadata'::text,jsonb_build_object(
  'post_id',p.id,'image_present',p.image_url IS NOT NULL,'video_present',p.video_url IS NOT NULL)
 FROM public.fan_feed_posts p WHERE p.author_id=p_owner
 UNION ALL
 SELECT 'account_scope_v10_receipt'::text,jsonb_build_object(
  'scope',p_scope,
  'account_wide_complete',
   (to_regclass('public.team_fanfeed_posts') IS NOT NULL AND to_regclass('public.fan_connection_requests') IS NOT NULL
    AND to_regclass('public.player_team_season_claims') IS NOT NULL AND to_regclass('public.player_team_affiliations') IS NOT NULL
    AND to_regclass('public.coach_team_requests') IS NOT NULL AND to_regclass('public.directory_team_requests') IS NOT NULL
    AND to_regclass('public.game_winner_picks') IS NOT NULL),
  'optional_sources_present',jsonb_build_object(
   'team_fanfeed_posts',to_regclass('public.team_fanfeed_posts') IS NOT NULL,
   'fan_connection_requests',to_regclass('public.fan_connection_requests') IS NOT NULL,
   'player_team_season_claims',to_regclass('public.player_team_season_claims') IS NOT NULL,
   'player_team_affiliations',to_regclass('public.player_team_affiliations') IS NOT NULL,
   'coach_team_requests',to_regclass('public.coach_team_requests') IS NOT NULL,
   'directory_team_requests',to_regclass('public.directory_team_requests') IS NOT NULL,
   'game_winner_picks',to_regclass('public.game_winner_picks') IS NOT NULL),
  'original_media_included',false,'private_chat_text_included',true,
  'attachment_metadata_included',true,'storage_paths_included',false,
  'credentials_or_provider_secrets_included',false,
  'account_record_scope_version','owned-records-v10-private-chat',
  'volume01_rewards_schema_state',
   CASE
    WHEN to_regclass('hoopcheck_rewards.days') IS NULL
     AND to_regclass('hoopcheck_rewards.ledger') IS NULL
     AND to_regclass('hoopcheck_rewards.unlocks') IS NULL
     AND to_regclass('hoopcheck_rewards.preferences') IS NULL
     AND to_regclass('hoopcheck_rewards.protection_used') IS NULL
     THEN 'schema_absent'
    WHEN to_regclass('hoopcheck_rewards.days') IS NOT NULL
     AND to_regclass('hoopcheck_rewards.ledger') IS NOT NULL
     AND to_regclass('hoopcheck_rewards.unlocks') IS NOT NULL
     AND to_regclass('hoopcheck_rewards.preferences') IS NOT NULL
     AND to_regclass('hoopcheck_rewards.protection_used') IS NOT NULL
     AND to_regprocedure('hoopcheck_rewards.export_owned(uuid)') IS NOT NULL
     THEN 'complete'
    ELSE 'incomplete'
   END);

 -- Production-only account tables are included by exact owner when installed.
 -- A present but incompatible table errors the job, preventing a partial export.
 IF to_regclass('public.team_fanfeed_posts') IS NOT NULL THEN
  RETURN QUERY EXECUTE
   'SELECT ''team_fanfeed_posts''::text,jsonb_build_object(''id'',id,''team_id'',team_id,''body'',body,''status'',status,''created_at'',created_at,''updated_at'',updated_at,''image_present'',image_url IS NOT NULL) FROM public.team_fanfeed_posts WHERE author_id=$1'
   USING p_owner;
 END IF;
 IF to_regclass('public.fan_connection_requests') IS NOT NULL THEN
  RETURN QUERY EXECUTE
   'SELECT ''fan_connection_requests''::text,jsonb_build_object(''id'',id,''message'',message,''status'',status,''responded_at'',responded_at,''created_at'',created_at) FROM public.fan_connection_requests WHERE requester_id=$1'
   USING p_owner;
 END IF;
 IF to_regclass('public.player_team_season_claims') IS NOT NULL THEN
  RETURN QUERY EXECUTE
   'SELECT ''player_team_season_claims''::text,jsonb_build_object(''team_id'',team_id,''womens_team_id'',womens_team_id,''season_start_year'',season_start_year,''season_end_year'',season_end_year,''start_date'',start_date,''end_date'',end_date,''verification_status'',verification_status,''created_at'',created_at) FROM public.player_team_season_claims WHERE player_id=$1'
   USING p_owner;
 END IF;
 IF to_regclass('public.player_team_affiliations') IS NOT NULL THEN
  RETURN QUERY EXECUTE
   'SELECT ''player_team_affiliations''::text,jsonb_build_object(''team_id'',team_id,''relationship'',relationship,''start_date'',start_date,''end_date'',end_date,''verified'',verified,''created_at'',created_at) FROM public.player_team_affiliations WHERE user_id=$1'
   USING p_owner;
 END IF;
 IF to_regclass('public.coach_team_requests') IS NOT NULL THEN
  RETURN QUERY EXECUTE
   'SELECT ''coach_team_requests''::text,jsonb_build_object(''team_id'',team_id,''requested_role'',requested_role,''note'',note,''status'',status,''created_at'',created_at,''reviewed_at'',reviewed_at) FROM public.coach_team_requests WHERE user_id=$1'
   USING p_owner;
 END IF;
 IF to_regclass('public.directory_team_requests') IS NOT NULL THEN
  RETURN QUERY EXECUTE
   'SELECT ''directory_team_requests''::text,jsonb_build_object(''team_name'',team_name,''country'',country,''city'',city,''league_name'',league_name,''note'',note,''status'',status,''created_at'',created_at,''reviewed_at'',reviewed_at) FROM public.directory_team_requests WHERE requester_id=$1'
   USING p_owner;
 END IF;
 IF to_regclass('public.game_winner_picks') IS NOT NULL THEN
  RETURN QUERY EXECUTE
   'SELECT ''game_winner_picks''::text,jsonb_build_object(''game_id'',game_id,''picked_team_id'',picked_team_id,''created_at'',created_at,''updated_at'',updated_at) FROM public.game_winner_picks WHERE user_id=$1'
   USING p_owner;
 END IF;
 SELECT count(*) INTO reward_sources
 FROM (VALUES
  (to_regclass('hoopcheck_rewards.days') IS NOT NULL),
  (to_regclass('hoopcheck_rewards.ledger') IS NOT NULL),
  (to_regclass('hoopcheck_rewards.unlocks') IS NOT NULL),
  (to_regclass('hoopcheck_rewards.preferences') IS NOT NULL),
  (to_regclass('hoopcheck_rewards.protection_used') IS NOT NULL)
 ) AS reward_source(present) WHERE present;
 IF reward_sources NOT IN (0,5) THEN
  RAISE EXCEPTION 'Volume 01 reward export schema incomplete';
 END IF;
 IF reward_sources=5 THEN
  IF to_regprocedure('hoopcheck_rewards.export_owned(uuid)') IS NULL THEN
   RAISE EXCEPTION 'Volume 01 reward export function missing';
  END IF;
  RETURN QUERY SELECT 'volume01_rewards'::text,hoopcheck_rewards.export_owned(p_owner);
 END IF;
END $account_records$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.account_records_v10_owned(text,uuid) FROM PUBLIC,anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION hoopcheck_export_private.private_chat_v10_owned(p_scope text,p_owner uuid)
RETURNS TABLE(section text,payload jsonb) LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path='' AS $projection$
DECLARE messages_count bigint; attachments_count bigint;
BEGIN
 IF p_scope IS DISTINCT FROM 'owned-records-v10-private-chat' THEN RETURN; END IF;
 IF p_owner IS NULL OR EXISTS(SELECT FROM hoopcheck_deletion_private.frozen_accounts WHERE owner_id=p_owner)
 THEN RAISE EXCEPTION 'Export owner unavailable' USING ERRCODE='42501'; END IF;
 -- The existing owner-only projection includes surviving-owner archives.
 SELECT count(*) INTO messages_count FROM hoop_dm_private.export_owned('owned-records-v7-basic-dm',p_owner);
 SELECT count(*) INTO attachments_count FROM hoop_dm_private.message_attachments a WHERE a.sender_id=p_owner;
 IF attachments_count<>(SELECT count(*) FROM hoop_dm_private.message_attachments a
  JOIN hoop_dm_private.messages m ON m.id=a.message_id AND m.conversation_id=a.conversation_id AND m.sender_id=a.sender_id
  JOIN hoop_dm_private.conversations c ON c.id=a.conversation_id AND a.sender_id IN(c.participant_a_id,c.participant_b_id)
  WHERE a.sender_id=p_owner AND a.kind IN ('photo','video','voice') AND a.size_bytes BETWEEN 1 AND 104857600)
 THEN RAISE EXCEPTION 'Private attachment inventory incomplete'; END IF;
 RETURN QUERY SELECT x.section,x.payload FROM hoop_dm_private.export_owned('owned-records-v7-basic-dm',p_owner) x;
 RETURN QUERY SELECT 'basic_dm_attachment_metadata'::text,jsonb_build_object(
  'message_id',a.message_id,'kind',a.kind,'bytes',a.size_bytes,'duration_seconds',a.duration_seconds,'width',a.width,'height',a.height,'created_at',a.created_at)
  FROM hoop_dm_private.message_attachments a WHERE a.sender_id=p_owner;
 RETURN QUERY SELECT 'private_chat_scope_receipt'::text,jsonb_build_object(
  'scope',p_scope,'dm_message_count',messages_count,'dm_attachment_count',attachments_count,
  'original_media_included',false,'account_wide_complete',false);
END $projection$;
REVOKE ALL ON FUNCTION hoopcheck_export_private.private_chat_v10_owned(text,uuid) FROM PUBLIC,anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION hoopcheck_export_private.work_one()
 RETURNS text
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
DECLARE pol hoopcheck_export_private.policy%ROWTYPE; j hoopcheck_export_private.jobs%ROWTYPE; n bigint; attachment_receipt jsonb; expired_id uuid; v10_on boolean:=false; test_guard_ok boolean;
BEGIN
 IF auth.jwt()->>'role' IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Worker required' USING ERRCODE='42501'; END IF;
 -- Retain the isolated Test scheduler and permit fence whenever present.
 IF to_regclass('hoopcheck_v9_qualification_private.scheduler_fence') IS NOT NULL
 OR to_regclass('hoopcheck_v9_qualification_private.permits') IS NOT NULL THEN
  IF to_regclass('hoopcheck_v9_qualification_private.scheduler_fence') IS NULL
  OR to_regclass('hoopcheck_v9_qualification_private.permits') IS NULL THEN RETURN 'disabled'; END IF;
  BEGIN
   EXECUTE 'LOCK TABLE hoopcheck_v9_qualification_private.scheduler_fence,hoopcheck_v9_qualification_private.permits IN SHARE MODE NOWAIT';
  EXCEPTION WHEN lock_not_available THEN RETURN 'disabled'; END;
  EXECUTE 'SELECT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.scheduler_fence WHERE singleton AND state IN (''off'',''released'')) AND NOT EXISTS(SELECT FROM hoopcheck_v9_qualification_private.permits WHERE state<>''sealed'')'
   INTO test_guard_ok;
  IF test_guard_ok IS NOT TRUE THEN RETURN 'disabled'; END IF;
 END IF;
 SELECT * INTO STRICT pol FROM hoopcheck_export_private.policy WHERE singleton FOR SHARE;
 IF to_regclass('hoopcheck_export_private.private_chat_v10_policy') IS NOT NULL THEN
  EXECUTE 'SELECT enabled FROM hoopcheck_export_private.private_chat_v10_policy WHERE singleton FOR SHARE' INTO v10_on;
 END IF;
 -- Expiration remains available after disabling new fulfillment.
 FOR expired_id IN SELECT id FROM hoopcheck_export_private.jobs WHERE state='ready' AND expires_at<=clock_timestamp() ORDER BY expires_at LIMIT 100 FOR UPDATE SKIP LOCKED LOOP
  PERFORM hoopcheck_export_private.expire_job(expired_id);
 END LOOP;
 IF NOT pol.enabled AND v10_on IS NOT TRUE THEN RETURN 'disabled'; END IF;
 SELECT * INTO j FROM hoopcheck_export_private.jobs WHERE scope_version IS DISTINCT FROM 'owned-records-v9-comment-media' AND state='queued' AND next_attempt<=clock_timestamp() AND (pol.enabled OR scope_version='owned-records-v10-private-chat') ORDER BY created_at,id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN 'idle'; END IF;
 -- Cleanup takes the owner fence BEFORE job rows. The snapshot already
 -- holds a job row, so try rather than wait and invert lock order.
 IF j.scope_version IN ('owned-records-v4-chat-attachments','owned-records-v5-comment-checks','owned-records-v10-private-chat')
  AND NOT pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended(j.owner_id::text,17001))
 THEN RETURN 'idle'; END IF;
 IF (j.scope_version IS DISTINCT FROM pol.scope_version AND NOT (j.scope_version='owned-records-v10-private-chat' AND v10_on IS TRUE))
 OR (j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks','owned-records-v10-private-chat') AND EXISTS(SELECT 1 FROM hoopcheck_deletion_private.frozen_accounts f WHERE f.owner_id=j.owner_id))
 OR NOT EXISTS(SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id=p.id WHERE p.id=j.owner_id AND p.moderation_status IN ('normal','warned','flagged') AND u.email_confirmed_at IS NOT NULL)
 THEN
  UPDATE hoopcheck_export_private.jobs SET state='failed',finished_at=clock_timestamp() WHERE id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'failed'); RETURN 'failed';
 END IF;
 UPDATE hoopcheck_export_private.jobs SET attempts=attempts+1 WHERE id=j.id RETURNING * INTO j;
 BEGIN
  INSERT INTO hoopcheck_export_private.records(job_id,ordinal,section,payload)
  SELECT j.id,row_number() OVER(ORDER BY q.section,q.payload::text),q.section,q.payload FROM (
 SELECT 'profile'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,display_name,username,first_name,last_name,bio,account_type,country,current_country,current_team,years_pro,profile_visibility,free_agent,hometown,nationality,birthdate,gender,created_at,updated_at,agreed_to_terms,terms_accepted_at,terms_version,theme_preference,preferred_language,height FROM public.profiles WHERE id=j.owner_id) r
 UNION ALL
 SELECT 'reviews'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,title,body,status,overall_rating,communication_rating,professionalism_rating,development_rating,payment_rating,player_season,team_id,coach_id,league_id,is_anonymous,created_at,updated_at,pay_on_time_rating,housing_rating,medical_support_rating,coaching_quality_rating,facilities_rating,playing_time_honesty_rating FROM public.reviews WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'womens_reviews'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,title,body,status,overall_rating,communication_rating,professionalism_rating,development_rating,payment_rating,womens_team_id,is_anonymous,created_at FROM public.womens_team_reviews WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'player_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,body,status,created_at,expires_at,post_kind,post_location,location_country,poll_options FROM public.feed_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'fan_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,team_id,womens_team_id,body,status,created_at,expires_at FROM public.fan_feed_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'feed_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,body,created_at,parent_id FROM public.feed_post_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'fan_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,body,created_at FROM public.fan_feed_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'review_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,review_id,body,status,created_at FROM public.review_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'sent_messages'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,request_id,body,created_at FROM public.player_contact_messages WHERE sender_id=j.owner_id) r
 UNION ALL
 SELECT 'outgoing_contact_requests'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,message,status,created_at,responded_at FROM public.player_contact_requests WHERE requester_id=j.owner_id) r
 UNION ALL
 SELECT 'group_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,channel_id,body,created_at FROM public.hoop_group_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'group_memberships'::text AS section, to_jsonb(r) AS payload FROM (SELECT space_id,joined_at FROM public.hoop_group_members WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'owned_groups'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,slug,name,description,category,created_at,accent_color,icon_key FROM public.hoop_group_spaces WHERE owner_id=j.owner_id) r
 UNION ALL
 SELECT 'club_group_memberships'::text AS section, to_jsonb(r) AS payload FROM (SELECT team_id,joined_at FROM public.team_fan_group_members WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'club_group_posts'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,team_id,body,created_at,status FROM public.team_fan_group_posts WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'club_group_comments'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,body,created_at FROM public.team_fan_group_comments WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'subscriptions'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,plan,status,access_status,current_period_end,cancel_at_period_end,billing_interval,created_at,updated_at FROM public.subscriptions WHERE user_id=j.owner_id AND j.scope_version IS DISTINCT FROM 'owned-records-v10-private-chat') r
 UNION ALL
 SELECT 'notification_metadata'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,target_type,notification_type,read_at,created_at FROM public.notifications WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.notification_activity_owned(j.owner_id) x WHERE j.scope_version IN ('owned-records-v5-comment-checks','owned-records-v10-private-chat')
 UNION ALL
 SELECT 'privacy_requests'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,request_type,status,created_at,updated_at,completed_at FROM public.privacy_requests WHERE requester_id=j.owner_id) r
 UNION ALL
 SELECT 'support_requests'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,subject,category,status,description,created_at,updated_at,resolved_at FROM public.support_tickets WHERE requester_id=j.owner_id) r
 UNION ALL
 SELECT 'support_messages'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,ticket_id,body,created_at FROM public.support_ticket_messages WHERE author_id=j.owner_id) r
 UNION ALL
 SELECT 'career_history'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,team_id,team_name,league_name,country,seasons,stop_order,is_public,created_at,updated_at FROM public.player_career_stops WHERE player_id=j.owner_id) r
 UNION ALL
 SELECT 'bookmarks'::text AS section, to_jsonb(r) AS payload FROM (SELECT post_id,created_at FROM public.feed_post_bookmarks WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'checks'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,post_id,created_at FROM public.feed_post_checks WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'poll_votes'::text AS section, to_jsonb(r) AS payload FROM (SELECT post_id,option_index,created_at FROM public.feed_poll_votes WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'posting_activity'::text AS section, to_jsonb(r) AS payload FROM (SELECT activity_date,created_at FROM public.feed_posting_activity WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'live_chat_messages'::text AS section, to_jsonb(r) AS payload FROM (SELECT id,game_id,body,created_at FROM public.fan_live_chat_messages WHERE user_id=j.owner_id) r
 UNION ALL
 SELECT 'arena_personal_attendance'::text, jsonb_build_object('id',e.id,'attended_on',e.attended_on,'game_label',e.game_label,'venue_label',e.venue_label,'recorded_at',e.recorded_at,'mode','personal_unverified') FROM hoopcheck_arena_personal.entries e WHERE j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks','owned-records-v10-private-chat') AND e.owner_id=j.owner_id
 UNION ALL
 SELECT 'arena_self_attendance'::text, jsonb_build_object('game_id',s.game_id,'recorded_at',s.recorded_at,'mode','self_reported') FROM public.native2_arena_self_checkins s WHERE j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks','owned-records-v10-private-chat') AND s.user_id=j.owner_id
 UNION ALL
 SELECT 'arena_venue_attendance'::text, jsonb_build_object('id',v.id,'game_id',v.game_id,'venue_id',v.venue_id,'checked_in_at',v.checked_in_at,'consent_recorded_at',v.consent_recorded_at,'status',v.status) FROM public.native2_arena_checkins v WHERE j.scope_version IN ('owned-records-v2-attendance','owned-records-v3-group-chat','owned-records-v4-chat-attachments','owned-records-v5-comment-checks','owned-records-v10-private-chat') AND v.user_id=j.owner_id
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.group_chat_owned(CASE WHEN j.scope_version IN ('owned-records-v4-chat-attachments','owned-records-v5-comment-checks','owned-records-v10-private-chat')
   THEN 'owned-records-v3-group-chat' ELSE j.scope_version END,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.chat_attachments_owned(CASE WHEN j.scope_version IN ('owned-records-v5-comment-checks','owned-records-v10-private-chat') THEN 'owned-records-v4-chat-attachments' ELSE j.scope_version END,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.comment_checks_owned(CASE WHEN j.scope_version='owned-records-v10-private-chat' THEN 'owned-records-v5-comment-checks' ELSE j.scope_version END,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.historical_career_v5_owned(CASE WHEN j.scope_version='owned-records-v10-private-chat' THEN 'owned-records-v5-comment-checks' ELSE j.scope_version END,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.achievement_claims_v5_owned(CASE WHEN j.scope_version='owned-records-v10-private-chat' THEN 'owned-records-v5-comment-checks' ELSE j.scope_version END,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.private_chat_v10_owned(j.scope_version,j.owner_id) x
 UNION ALL
 SELECT x.section,x.payload FROM hoopcheck_export_private.account_records_v10_owned(j.scope_version,j.owner_id) x
  ) q LIMIT pol.max_rows+1;
  GET DIAGNOSTICS n=ROW_COUNT;
  IF n>pol.max_rows THEN RAISE EXCEPTION 'Export exceeds approved row limit'; END IF;
  IF j.scope_version IN ('owned-records-v4-chat-attachments','owned-records-v5-comment-checks','owned-records-v10-private-chat') THEN
   SELECT r.payload INTO STRICT attachment_receipt FROM hoopcheck_export_private.records r
    WHERE r.job_id=j.id AND r.section='chat_attachment_scope_receipt';
   IF (attachment_receipt->>'owned_dm_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='sent_dm_attachment_metadata')
   OR (attachment_receipt->>'owned_group_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='sent_group_attachment_metadata')
   OR (SELECT sum(octet_length(section)+octet_length(payload::text)) FROM hoopcheck_export_private.records WHERE job_id=j.id)>16777216
   THEN RAISE EXCEPTION 'Export attachment receipt or total byte bound not verified'; END IF;
  END IF;
  IF j.scope_version='owned-records-v10-private-chat' THEN
   SELECT r.payload INTO STRICT attachment_receipt FROM hoopcheck_export_private.records r
    WHERE r.job_id=j.id AND r.section='account_scope_v10_receipt';
   IF (attachment_receipt->>'account_wide_complete') IS DISTINCT FROM 'true'
   THEN RAISE EXCEPTION 'Account record source inventory incomplete'; END IF;
   SELECT r.payload INTO STRICT attachment_receipt FROM hoopcheck_export_private.records r
    WHERE r.job_id=j.id AND r.section='private_chat_scope_receipt';
   IF (attachment_receipt->>'dm_message_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='basic_dm_sent_messages')
   OR (attachment_receipt->>'dm_attachment_count')::bigint<>(SELECT count(*) FROM hoopcheck_export_private.records WHERE job_id=j.id AND section='basic_dm_attachment_metadata')
   OR (SELECT sum(octet_length(section)+octet_length(payload::text)) FROM hoopcheck_export_private.records WHERE job_id=j.id)>16777216
   THEN RAISE EXCEPTION 'Private chat export receipt or byte bound not verified'; END IF;
  END IF;
  UPDATE hoopcheck_export_private.jobs SET state='ready',row_count=n,finished_at=clock_timestamp(),expires_at=clock_timestamp()+pol.download_ttl WHERE id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,'ready');
  RETURN 'ready';
 EXCEPTION WHEN OTHERS THEN
  -- Inner transaction rolls back all records. Never log SQLERRM or payload.
  UPDATE hoopcheck_export_private.jobs SET state=CASE WHEN attempts>=pol.max_attempts THEN 'failed' ELSE 'queued' END,
    next_attempt=clock_timestamp()+pol.retry_delay,finished_at=CASE WHEN attempts>=pol.max_attempts THEN clock_timestamp() ELSE NULL END WHERE id=j.id;
  INSERT INTO hoopcheck_export_private.events(job_id,event) VALUES(j.id,CASE WHEN j.attempts>=pol.max_attempts THEN 'failed' ELSE 'retry' END);
  RETURN CASE WHEN j.attempts>=pol.max_attempts THEN 'failed' ELSE 'retry' END;
 END;
END $function$
;
-- Keep the existing policy constraint and active V5 scope until the client
-- admission, versioned request wrapper and storage lifecycle are qualified.

DO $upgrade_after$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.work_one()') AND md5(prosrc)='3d52973c14ea26f21610ffce2048fe57' AND prosecdef IS TRUE AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,service_role=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.private_chat_v10_owned(text,uuid)') AND md5(prosrc)='6d177368b7785ac24bd2df683035ce95' AND prosecdef IS FALSE AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.owner_action(text,uuid,bigint)') AND md5(prosrc)='81485c8022914260ed76c429b8cd5af1' AND prosecdef IS TRUE AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('public.account_export_job(text,uuid,bigint)') AND md5(prosrc)='59e21dab6b802e7b2c3e4b581ac7fe40' AND prosecdef IS FALSE AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('public.account_export_job_v10(text,uuid,bigint,text)') AND md5(prosrc)='b65b34df85cefb6c6885b54dd1757bb1' AND prosecdef IS TRUE AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres,authenticated=X/postgres}')
 OR NOT EXISTS(SELECT FROM pg_proc WHERE oid=to_regprocedure('hoopcheck_export_private.account_records_v10_owned(text,uuid)') AND md5(prosrc)='75fd1e5122fbb59b31979ac87072cc45' AND prosecdef IS FALSE AND pg_get_userbyid(proowner)='postgres' AND proconfig=ARRAY['search_path=""'] AND proacl::text='{postgres=X/postgres}')
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.private_chat_v10_policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_export_private.policy WHERE singleton AND NOT enabled)
 OR NOT EXISTS(SELECT FROM hoopcheck_app_review_private.settings WHERE singleton AND NOT enabled)
 OR EXISTS(SELECT FROM hoopcheck_app_review_private.sessions)
 OR EXISTS(SELECT FROM hoopcheck_app_review_private.apple_operations)
 OR EXISTS(SELECT FROM hoopcheck_app_review_qualification.permit)
 THEN RAISE EXCEPTION 'Exact disabled V10 successor postimage held'; END IF;
END $upgrade_after$;
ROLLBACK;
