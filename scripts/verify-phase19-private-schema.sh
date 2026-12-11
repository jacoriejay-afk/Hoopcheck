#!/usr/bin/env bash
# Read-only guard for an existing, private, independently sanitized restore.
set -euo pipefail
: "${HOOPCHECK_ACCEPTANCE_SHA:?Set reviewed checkout SHA}"
[[ "${HOOPCHECK_LOCAL_ACCEPTANCE:-}" == on ]]
[[ "$(git rev-parse HEAD)" == "$HOOPCHECK_ACCEPTANCE_SHA" ]]
[[ "${PGDATABASE:-}" == hoopcheck_phase19_acceptance && "${PGHOST:-}" == /* ]]
[[ -z "${PGHOSTADDR:-}" && -z "${PGSERVICE:-}" && -z "${PGSERVICEFILE:-}" && -z "${PGOPTIONS:-}" ]]
root="$(git rev-parse --show-toplevel)"
dir="$root/docs/phase19-schema-acceptance"
umask 077
actual="$(mktemp)"
trap 'rm -f "$actual"' EXIT
psql -X -w -qAt --set=ON_ERROR_STOP=1 --file="$dir/local-read-only-guard.sql" >"$actual"
python3 - "$dir/production-catalog-fingerprint-20261210.json" "$actual" <<'PY'
import json,sys
with open(sys.argv[1]) as f: expected=json.load(f)
with open(sys.argv[2]) as f: actual=json.load(f)
if actual != expected:
    print("FAIL: catalog mismatch; no migration rehearsal authorized")
    if expected.get("server_major") != actual.get("server_major"):
        print("PostgreSQL major differs")
    e,a=expected.get("groups",{}),actual.get("groups",{})
    for k in sorted(set(e)|set(a)):
        if e.get(k)!=a.get(k):
            print(f"{k}: expected {e.get(k)}, actual {a.get(k)}")
    sys.exit(1)
print("PASS: all 12 captured catalog groups match the reviewed production fingerprint.")
print("This is preflight only, not proof of full schema identity or feature acceptance.")
PY
