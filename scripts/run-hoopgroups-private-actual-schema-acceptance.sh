#!/usr/bin/env bash
# Review-only, independently verified disposable restore; never run on hosted databases.
set -euo pipefail
: "${HOOPCHECK_ACCEPTANCE_SHA:?Supply exact reviewed candidate SHA}"
[[ "${HOOPCHECK_LOCAL_ACCEPTANCE:-}" == on && "$(git rev-parse HEAD)" == "$HOOPCHECK_ACCEPTANCE_SHA" ]] || exit 1
[[ "${PGDATABASE:-}" == hoopcheck_step2_acceptance && -z "${PGHOSTADDR:-}" && -z "${PGSERVICE:-}" && -z "${PGSERVICEFILE:-}" ]] || exit 1
[[ "${PGHOST:-}" == /* || "${PGHOST:-}" == 127.0.0.1 || "${PGHOST:-}" == ::1 ]] || exit 1
tmp="$(mktemp)"; trap 'rm -f "$tmp"' EXIT
chmod 600 "$tmp"
cat > "$tmp" <<'SQL'
\set ON_ERROR_STOP on
BEGIN;
DO $$ BEGIN
 IF current_database()<>'hoopcheck_step2_acceptance' OR current_setting('server_version_num')::integer<>170012
 OR (inet_server_addr() IS NOT NULL AND inet_server_addr() NOT IN ('127.0.0.1'::inet,'::1'::inet))
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>221
 OR (SELECT count(*) FROM pg_policies)<>231
 OR (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal)<>41
 OR (SELECT count(*) FROM pg_default_acl)<>24
 OR EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM public.hoop_group_posts)
 OR to_regnamespace('hoopcheck_group_access') IS NOT NULL
 OR EXISTS(SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('hoop_group_spaces','hoop_group_channels') AND column_name='visibility')
 THEN RAISE EXCEPTION 'Refusing non-isolated or non-baseline schema'; END IF;
END $$;
SQL
for f in supabase/candidates/hoopgroups_private_access_review_only.sql supabase/tests/hoopgroups_private_access_actual_schema.sql; do
  printf 'Source %s ' "$f"
  git show "$HOOPCHECK_ACCEPTANCE_SHA:$f" | sha256sum
  git show "$HOOPCHECK_ACCEPTANCE_SHA:$f" | awk 'tolower($0)!="begin;" && tolower($0)!="commit;"' >>"$tmp"
done
cat >>"$tmp" <<'SQL'
ROLLBACK;
DO $$ BEGIN
 IF EXISTS(SELECT FROM auth.users) OR EXISTS(SELECT FROM public.hoop_group_posts)
 OR EXISTS(SELECT FROM public.hoop_group_spaces WHERE slug='qa-private-accept-public' OR id='c1111111-1111-4111-8111-111111111111')
 OR to_regnamespace('hoopcheck_group_access') IS NOT NULL
 OR EXISTS(SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name IN ('hoop_group_spaces','hoop_group_channels') AND column_name='visibility')
 OR (SELECT count(*) FROM supabase_migrations.schema_migrations)<>221
 OR (SELECT count(*) FROM pg_policies)<>231
 OR (SELECT count(*) FROM pg_trigger WHERE NOT tgisinternal)<>41
 OR (SELECT count(*) FROM pg_default_acl)<>24
 THEN RAISE EXCEPTION 'Rollback readback failed'; END IF;
 RAISE NOTICE 'PASS: rollback counts, private schema and synthetic fixture absence';
END $$;
SQL
printf 'Candidate %s\n' "$HOOPCHECK_ACCEPTANCE_SHA"
psql -X --no-password --file="$tmp"
