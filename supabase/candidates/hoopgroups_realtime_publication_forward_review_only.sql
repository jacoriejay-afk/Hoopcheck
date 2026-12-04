-- ============================================================================
-- REVIEW ONLY. NOT APPLIED. REQUIRES SEPARATE OWNER AUTHORIZATION.
--
-- HoopGroups realtime publication: add the eight public.hoop_group_* tables
-- to the Supabase realtime publication "supabase_realtime".
--
-- Current production state (2026-12-04, from the live schema dump): the
-- publication "supabase_realtime" contains exactly four tables --
--   fan_live_chat_messages, fan_live_chat_presence, fan_live_games,
--   player_contact_messages
-- and NONE of the eight hoop_group_* tables. After this candidate, the
-- publication also contains the eight tables listed below. No other
-- publication membership changes.
--
-- This candidate is idempotent: each table is added only if it is not
-- already a member of the publication, so re-running it is safe. It makes
-- no data change, creates no table, function, policy, or grant, and does
-- not change any client code. The client only subscribes when
-- HOOPGROUPS_REALTIME_ENABLED is "true" (see the authorization brief); the
-- polling fallback (mobile 25 s, web 15 s) keeps working without realtime.
--
-- Realtime respects Row Level Security: every one of the eight tables has
-- RLS enabled in production (none is FORCED, which is the standard owner
-- bypass and does not affect realtime subscribers, who connect as the
-- authenticated user). Publishing a table does not bypass its policies; a
-- subscriber only receives rows its RLS policies permit. Policy counts in
-- production: hoop_group_spaces 7, hoop_group_channels 7, hoop_group_posts 7,
-- hoop_group_members 7, hoop_group_post_reads 2, hoop_group_blocks 5,
-- hoop_group_reports 4, hoop_group_moderation_events 2.
--
-- Rollback (exact): for each table below, run
--   ALTER PUBLICATION "supabase_realtime" DROP TABLE ONLY "public"."<table>";
-- That restores the publication to the four-table state. Dropping a table
-- from the publication does not delete the table or its data.
-- ============================================================================
DO $hg$
DECLARE
  t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'hoop_group_spaces',
    'hoop_group_channels',
    'hoop_group_posts',
    'hoop_group_members',
    'hoop_group_post_reads',
    'hoop_group_blocks',
    'hoop_group_reports',
    'hoop_group_moderation_events'
  ] LOOP
    IF NOT EXISTS (
      SELECT 1 FROM pg_publication_tables
      WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public'
        AND tablename = t
    ) THEN
      EXECUTE format('ALTER PUBLICATION "supabase_realtime" ADD TABLE ONLY "public".%I', t);
      RAISE NOTICE 'added % to supabase_realtime', t;
    ELSE
      RAISE NOTICE '% already in supabase_realtime', t;
    END IF;
  END LOOP;
END
$hg$;

-- Verification: all eight tables must be members afterwards.
DO $hg_verify$
DECLARE
  missing text[];
BEGIN
  SELECT array_agg(t) INTO missing
  FROM unnest(ARRAY[
    'hoop_group_spaces',
    'hoop_group_channels',
    'hoop_group_posts',
    'hoop_group_members',
    'hoop_group_post_reads',
    'hoop_group_blocks',
    'hoop_group_reports',
    'hoop_group_moderation_events'
  ]) AS t
  WHERE NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = t
  );
  IF missing IS NOT NULL THEN
    RAISE EXCEPTION 'HoopGroups realtime publication incomplete; missing: %', missing;
  END IF;
  RAISE NOTICE 'HOOPGROUPS REALTIME VERIFICATION PASS: all 8 hoop_group_* tables are in supabase_realtime';
END
$hg_verify$;
