#!/usr/bin/env bash
# Local-only CI diagnostics. Never emit a private CLI log or local status JSON.
story_startup_error_class() {
  local log="$1"
  if LC_ALL=C grep -Eiq 'data limit exceeded|toomanyrequests|rate limit (has been )?exceeded|429[[:space:]]+too many requests|pull rate limit' "$log"; then
    printf '%s\n' 'REGISTRY_RATE_LIMIT'
  elif LC_ALL=C grep -Eiq 'no space left on device|disk quota exceeded' "$log"; then
    printf '%s\n' 'RUNNER_DISK_EXHAUSTED'
  elif LC_ALL=C grep -Eiq 'cannot connect to the docker daemon|docker daemon is not running|error during connect:.*docker.sock|permission denied.*docker.sock' "$log"; then
    printf '%s\n' 'DOCKER_UNAVAILABLE'
  elif LC_ALL=C grep -Eiq 'address already in use|port is already allocated' "$log"; then
    printf '%s\n' 'PORT_CONFLICT'
  elif LC_ALL=C grep -Eiq 'manifest unknown|manifest not found|no matching manifest|pull access denied|registry.*unauthorized|unauthorized.*registry' "$log"; then
    printf '%s\n' 'REGISTRY_IMAGE_ACCESS'
  elif LC_ALL=C grep -Eiq 'i/o timeout|connection timed out|context deadline exceeded|temporary failure in name resolution|connection reset by peer|TLS handshake timeout' "$log"; then
    printf '%s\n' 'NETWORK_TIMEOUT_OR_FAILURE'
  elif LC_ALL=C grep -Eiq 'unhealthy|failed health check|health check failed' "$log"; then
    printf '%s\n' 'LOCAL_CONTAINER_UNHEALTHY'
  else
    printf '%s\n' 'UNCLASSIFIED'
  fi
}
story_private_step() {
  local phase="$1" log="$2" rc
  shift 2
  case "$phase" in
    DOCKER_CHECK|CLI_VERSION|CLI_INIT|CLI_START|CLI_STATUS) ;;
    *) return 2 ;;
  esac
  printf 'Story local fixture: %s started\n' "$phase"
  if "$@" >"$log" 2>&1; then
    printf 'Story local fixture: %s completed\n' "$phase"
  else
    rc=$?
    # Only fixed, allowlisted classes, phase, and numeric exit status escape.
    printf '::error::Story local fixture phase=%s class=%s exit=%d\n' "$phase" "$(story_startup_error_class "$log")" "$rc"
    return "$rc"
  fi
}
