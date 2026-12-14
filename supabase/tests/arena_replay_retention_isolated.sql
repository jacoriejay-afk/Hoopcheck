\set ON_ERROR_STOP on
DO $guard$ BEGIN
 IF current_database()<>'hoopcheck_arena_replay_test' OR to_regclass('public.native2_arena_attestations') IS NOT NULL THEN RAISE EXCEPTION 'Disposable replay fixture only'; END IF;
END $guard$;
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN;
CREATE ROLE arena_fixture_operator NOLOGIN;
CREATE TABLE public.native2_arena_attestations(
 id uuid PRIMARY KEY, issuer_id uuid NOT NULL,user_id uuid NOT NULL,game_id uuid NOT NULL,
 venue_id uuid NOT NULL,event_digest text NOT NULL,observed_at timestamptz NOT NULL,
 UNIQUE(issuer_id,event_digest)
);
GRANT SELECT,INSERT ON public.native2_arena_attestations TO arena_fixture_operator;
INSERT INTO public.native2_arena_attestations VALUES(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','11111111-1111-4111-8111-111111111111',
 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1','dddddddd-dddd-4ddd-8ddd-ddddddddddd1',repeat('a',64),now());
\ir ../candidates/native2_arena_replay_retention_review_only.sql
DO $test$ BEGIN
 IF (SELECT count(*) FROM hoopcheck_arena_replay.reservations)<>1
 OR has_schema_privilege('authenticated','hoopcheck_arena_replay','USAGE')
 OR has_table_privilege('service_role','hoopcheck_arena_replay.reservations','SELECT')
 OR has_table_privilege('arena_fixture_operator','hoopcheck_arena_replay.reservations','INSERT')
 OR has_function_privilege('authenticated','hoopcheck_arena_replay.reserve_attestation()','EXECUTE')
 THEN RAISE EXCEPTION 'Backfill or grants failed'; END IF;
END $test$;
-- Simulate evidence removal in this disposable database only.
DELETE FROM public.native2_arena_attestations;
SET ROLE arena_fixture_operator;
DO $test$ BEGIN
 BEGIN
  INSERT INTO public.native2_arena_attestations VALUES(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2','22222222-2222-4222-8222-222222222222',
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc2','dddddddd-dddd-4ddd-8ddd-ddddddddddd2',repeat('b',64),now());
  RAISE EXCEPTION 'Detached event ID replay accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 BEGIN
  INSERT INTO public.native2_arena_attestations VALUES(
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','22222222-2222-4222-8222-222222222222',
  'cccccccc-cccc-4ccc-8ccc-ccccccccccc2','dddddddd-dddd-4ddd-8ddd-ddddddddddd2',repeat('a',64),now());
  RAISE EXCEPTION 'Detached issuer digest replay accepted';
 EXCEPTION WHEN unique_violation THEN NULL; END;
 INSERT INTO public.native2_arena_attestations VALUES(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','22222222-2222-4222-8222-222222222222',
 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2','dddddddd-dddd-4ddd-8ddd-ddddddddddd2',repeat('c',64),now());
 INSERT INTO public.native2_arena_attestations VALUES(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','22222222-2222-4222-8222-222222222222',
 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2','dddddddd-dddd-4ddd-8ddd-ddddddddddd2',repeat('d',64),now()) ON CONFLICT DO NOTHING;
END $test$;
RESET ROLE;
DO $test$ BEGIN
 IF (SELECT count(*) FROM hoopcheck_arena_replay.reservations)<>2 OR (SELECT count(*) FROM public.native2_arena_attestations)<>1
 THEN RAISE EXCEPTION 'Atomic reservation failure'; END IF;
 BEGIN
  UPDATE public.native2_arena_attestations SET event_digest=repeat('e',64);
  RAISE EXCEPTION 'Mutable replay key accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $test$;
BEGIN;
INSERT INTO public.native2_arena_attestations VALUES(
 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4','bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1','22222222-2222-4222-8222-222222222222',
 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2','dddddddd-dddd-4ddd-8ddd-ddddddddddd2',repeat('d',64),now());
ROLLBACK;
DO $test$ BEGIN IF (SELECT count(*) FROM hoopcheck_arena_replay.reservations)<>2 THEN RAISE EXCEPTION 'Aborted reservation persisted'; END IF; END $test$;
\echo PASS: replay key backfill, private ACL, detached evidence replay rejection, immutable keys, conflict and transaction behavior
