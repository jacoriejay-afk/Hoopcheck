#!/usr/bin/env bash
# Run the reviewed FanFeed SQL only inside a disposable local database.
set -euo pipefail
root=docs/team-hq-claim-boundary-review
for script in scoped-staff-foundation-forward fanfeed-scoped-publish-forward fanfeed-scoped-publish-unused-rollback; do
  test "$(tail -n 1 "$root/$script-rehearsal-only.sql")" = "ROLLBACK;"
done
# Retry only image acquisition; never retry or suppress SQL assertions.
if ! docker image inspect docker.io/library/postgres@sha256:00bac32e99d4924150fa2a55aa5ae7ef0cea493b04f9484af55219ca20152a57 >/dev/null 2>&1; then
  for attempt in 1 2 3; do
    if docker pull docker.io/library/postgres@sha256:00bac32e99d4924150fa2a55aa5ae7ef0cea493b04f9484af55219ca20152a57; then break; fi
    if [ "$attempt" -eq 3 ]; then exit 1; fi
    sleep "$((attempt * 10))"
  done
fi
fixture=$(docker run --pull never --rm -d --network none -e POSTGRES_PASSWORD=fixture-only -e POSTGRES_DB=hoopcheck_scoped_staff_fixture docker.io/library/postgres@sha256:00bac32e99d4924150fa2a55aa5ae7ef0cea493b04f9484af55219ca20152a57)
trap 'docker stop "$fixture" >/dev/null' EXIT
for i in {1..30}; do
 if docker exec "$fixture" pg_isready -h 127.0.0.1 -U postgres -d hoopcheck_scoped_staff_fixture >/dev/null; then break; fi
 sleep 1
done
{
 cat "$root/scoped-staff-fixture-prefix.sql"
 sed '$d' "$root/scoped-staff-foundation-forward-rehearsal-only.sql"
 cat <<'SQL'
CREATE TABLE public.team_fanfeed_posts(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),team_id uuid NOT NULL REFERENCES public.teams(id) ON DELETE CASCADE,author_id uuid NOT NULL,body text NOT NULL,image_url text,status text NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.team_fanfeed_posts ENABLE ROW LEVEL SECURITY;
GRANT USAGE ON SCHEMA auth TO authenticated;
GRANT SELECT,DELETE ON public.team_fanfeed_posts TO authenticated;
CREATE FUNCTION public.team_hq_can_manage_men(uuid) RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
CREATE FUNCTION public.is_current_user_admin_or_moderator() RETURNS boolean LANGUAGE sql AS $$SELECT false$$;
CREATE FUNCTION public.team_hq_publish_moderated_update(uuid,uuid,text,text) RETURNS jsonb LANGUAGE sql AS $$SELECT NULL::jsonb$$;
CREATE POLICY "approved team claimants delete own official updates" ON public.team_fanfeed_posts FOR DELETE TO authenticated USING (author_id=(select auth.uid()) AND public.team_hq_can_manage_men(team_id));
-- Deliberately simulate a matching legacy follow, including ID collisions.
CREATE POLICY legacy_read ON public.team_fanfeed_posts FOR SELECT TO authenticated USING (status='published');
SQL
 sed '/^BEGIN; SET LOCAL/d;$d' "$root/fanfeed-scoped-publish-forward-rehearsal-only.sql"
 cat <<'SQL'
SET LOCAL ROLE service_role;
SET LOCAL fixture.role='service_role';
SELECT public.team_hq_publish_moderated_update_scoped('22222222-2222-4222-8222-222222222222','women','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','women delete',NULL);
SELECT public.team_hq_publish_moderated_update_scoped('22222222-2222-4222-8222-222222222222','women','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','women publication',NULL);
SELECT public.team_hq_publish_moderated_update_scoped('11111111-1111-4111-8111-111111111111','men','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','men publication',NULL);
DO $$ BEGIN
 BEGIN PERFORM public.team_hq_publish_moderated_update_scoped('11111111-1111-4111-8111-111111111111','women','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','foreign scope',NULL); RAISE EXCEPTION 'Foreign scoped writer succeeded'; EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE;
SET LOCAL ROLE authenticated;
SET LOCAL fixture.role='authenticated';
SET LOCAL fixture.actor='33333333-3333-4333-8333-333333333333';
DO $$ BEGIN
 IF (SELECT array_agg(directory) FROM public.team_fanfeed_posts) IS DISTINCT FROM ARRAY['men'] THEN RAISE EXCEPTION 'Women post leaked to legacy follow'; END IF;
 IF has_function_privilege('authenticated','public.team_hq_publish_moderated_update_scoped(uuid,text,uuid,text,text)','EXECUTE') THEN RAISE EXCEPTION 'Moderation write bypass'; END IF;
END $$;
SET LOCAL fixture.actor='22222222-2222-4222-8222-222222222222';
SET LOCAL fixture.session='yes';
SET LOCAL fixture.mfa='yes';
DO $$ DECLARE removed integer;
BEGIN
 IF (SELECT count(*) FROM public.team_fanfeed_posts WHERE directory='women')<>2 THEN RAISE EXCEPTION 'Owner cannot read own posts'; END IF;
 DELETE FROM public.team_fanfeed_posts WHERE body='women delete';
 GET DIAGNOSTICS removed=ROW_COUNT;
 IF removed<>1 THEN RAISE EXCEPTION 'Owner cannot delete own post'; END IF;
END $$;
RESET ROLE;
DELETE FROM public.womens_teams WHERE id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
DO $$ BEGIN IF (SELECT array_agg(directory) FROM public.team_fanfeed_posts) IS DISTINCT FROM ARRAY['men'] THEN RAISE EXCEPTION 'Wrong directory cascade'; END IF; END $$;
SQL
 sed '/^BEGIN; SET LOCAL/d;$d' "$root/fanfeed-scoped-publish-unused-rollback-rehearsal-only.sql"
 cat <<'SQL'
DO $$ BEGIN
 IF NOT EXISTS(SELECT FROM pg_constraint WHERE conrelid='public.team_fanfeed_posts'::regclass AND conname='team_fanfeed_posts_team_id_fkey')
 OR EXISTS(SELECT FROM pg_policy WHERE polrelid='public.team_fanfeed_posts'::regclass AND polname='team_fanfeed_womens_read_hold')
 OR has_function_privilege('authenticated','public.team_hq_can_manage(text,uuid)','EXECUTE')
 OR (SELECT count(*) FROM public.team_fanfeed_posts)<>1
 THEN RAISE EXCEPTION 'Scoped FanFeed rollback did not restore original state'; END IF;
END $$;
ROLLBACK;
SELECT 'PASS FanFeed scoped ownership, read isolation, directory cascades and rollback';
SQL
} | docker exec -i "$fixture" psql -X -v ON_ERROR_STOP=1 -U postgres -d hoopcheck_scoped_staff_fixture
