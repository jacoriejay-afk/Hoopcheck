#!/usr/bin/env bash
# Retry only a bounded Maven Central rate-limit failure; never change repositories,
# dependencies, verification, Gradle flags, or the command's final exit status.
set -euo pipefail
if (( $# == 0 )); then exit 2; fi
log=$(mktemp)
trap 'rm -f "$log"' EXIT
for attempt in 1 2 3; do
  if "$@" 2>&1 | tee "$log"; then
    exit 0
  else
    statuses=("${PIPESTATUS[@]}")
  fi
  if (( statuses[1] != 0 )); then exit "${statuses[1]}"; fi
  status=${statuses[0]}
  if (( attempt == 3 )) || ! grep -Eiq 'https://(repo\.maven\.apache\.org|repo1\.maven\.org)/maven2/[^[:space:]]*[[:space:]].*(Received status code 429|HTTP(/[^[:space:]]+)?[[:space:]]+429|429 Too Many Requests)' "$log"; then
    exit "$status"
  fi
  delay=$((15 * attempt))
  printf 'Maven Central rate limited dependency retrieval; retry %s/2 in %ss.\n' "$attempt" "$delay" >&2
  sleep "$delay"
done
