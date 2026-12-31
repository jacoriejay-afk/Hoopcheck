#!/usr/bin/env bash
# Strictly ephemeral synthetic only. Run only in approved standard public CI.
set -euo pipefail
mode=${1:-export}
case "$mode" in export|deletion-bearer|dm2) ;; *) exit 2 ;; esac
umask 077
unset DOCKER_HOST DOCKER_CONTEXT DOCKER_TLS_VERIFY DOCKER_CERT_PATH
test "${GITHUB_ACTIONS:-}" = true
test "${GITHUB_REPOSITORY:-}" = jacoriejay-afk/Hoopcheck
test "${RUNNER_ENVIRONMENT:-}" = github-hosted
test "${RUNNER_OS:-}" = Linux
[[ "${GITHUB_RUN_ID:-}" =~ ^[0-9]{1,24}$ ]]
test "${GITHUB_EVENT_NAME:-}" = pull_request
test -n "${RUNNER_TEMP:-}" && test -d "${RUNNER_TEMP}"
test -n "${GITHUB_WORKSPACE:-}" && test -d "${GITHUB_WORKSPACE}"
expected_cli=2.84.2
test "$(env -i PATH="$PATH" HOME="$HOME" supabase --version 2>/dev/null)" = "$expected_cli"
test "$(docker context show)" = default
test "$(docker context inspect default --format '{{ .Endpoints.docker.Host }}')" = unix:///var/run/docker.sock
docker_version=$(docker version --format '{{.Server.Version}}')
[[ "$docker_version" =~ ^([0-9]+)\. ]] && (( BASH_REMATCH[1] >= 28 )) || { echo "Docker 28+ is required for loopback containment."; exit 1; }
project=hc-v5-fixture-${GITHUB_RUN_ID}
workspace=${GITHUB_WORKSPACE}
stack=$(mktemp -d "$RUNNER_TEMP/hc-v5.XXXXXX")
network_name="$project-net"
network_id=
mkdir "$stack/home" "$stack/supabase"
cli() { env -i PATH="$PATH" HOME="$stack/home" supabase --network-id "$network_name" "$@"; }
private_file() {
  [[ -f "$1" && ! -L "$1" ]] && [[ $(stat -c '%a' "$1") = 600 ]]
}
cleanup() {
  local status=$? remaining
  trap - EXIT INT TERM
  if [[ -n "$network_id" ]]; then
    if ! (cd "$stack" && cli stop --no-backup) >"$stack/stop.log" 2>&1; then
      echo "Synthetic stack cleanup could not be verified."
      status=1
    fi
    if ! remaining=$(docker ps -aq --filter "label=com.supabase.cli.project=$project") || [[ -n "$remaining" ]]; then
      echo "Synthetic stack container removal was not verified."
      status=1
    fi
    if ! remaining=$(docker volume ls -q --filter "label=com.supabase.cli.project=$project") || [[ -n "$remaining" ]]; then
      echo "Synthetic stack volume removal was not verified."
      status=1
    fi
    if docker network inspect "$network_id" >/dev/null 2>&1; then
      docker network rm "$network_id" >/dev/null || status=1
    fi
    if ! remaining=$(docker network ls -q --filter "label=hoopcheck.v5.fixture=$project") || [[ -n "$remaining" ]]; then
      echo "Synthetic stack network removal was not verified."
      status=1
    fi
  fi
  rm -f -- "$stack/status.json" "$stack/start.log" "$stack/stop.log" "$stack/supabase/config.toml"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
cat > "$stack/supabase/config.toml" <<CFG
project_id = "$project"
[api]
enabled = true
port = 54321
schemas = ["public"]
[db]
port = 54322
major_version = 17
[db.seed]
enabled = false
[auth]
enabled = true
site_url = "http://127.0.0.1:54321"
enable_signup = false
[auth.email]
enable_signup = true
enable_confirmations = true
[storage]
enabled = true
[realtime]
enabled = false
[studio]
enabled = false
[inbucket]
enabled = false
[analytics]
enabled = false
[edge_runtime]
enabled = false
CFG
private_file "$stack/supabase/config.toml"
network_id=$(docker network create --driver bridge --label "hoopcheck.v5.fixture=$project" \
  -o com.docker.network.bridge.host_binding_ipv4=127.0.0.1 "$network_name")
[[ "$network_id" =~ ^[a-f0-9]{64}$ ]]
docker network inspect "$network_id" | jq -ec --arg id "$network_id" --arg n "$network_name" --arg p "$project" '.|length == 1 and (.[0] | .Id==$id and .Name==$n and .Driver=="bridge" and .Labels["hoopcheck.v5.fixture"]==$p and .Options["com.docker.network.bridge.host_binding_ipv4"]=="127.0.0.1")' >/dev/null
(
  cd "$stack"
  # New CWD, no checkout migrations, no remote link or seed, no ignored
  # health checks, no outbound account keys. Local logs stay in temp.
  if ! cli start >"$stack/start.log" 2>&1; then
    # The log can contain credentials. Emit only a fixed diagnostic category.
    reason=unclassified
    if grep -Eqi 'no space left on device|disk quota exceeded' "$stack/start.log"; then reason=disk_capacity
    elif grep -Eqi 'port is already allocated|address already in use|failed to bind' "$stack/start.log"; then reason=port_conflict
    elif grep -Eqi 'error pulling image|failed to (pull|resolve)|manifest unknown|toomanyrequests|pull access denied' "$stack/start.log"; then reason=image_pull
    elif grep -Eqi 'unhealthy|health check|healthcheck' "$stack/start.log"; then reason=health_check
    elif grep -Eqi 'context deadline exceeded|timed out|timeout' "$stack/start.log"; then reason=timeout
    elif grep -Eqi 'invalid config|failed to parse|unknown flag' "$stack/start.log"; then reason=configuration
    elif grep -Eqi 'failed to start container|error response from daemon' "$stack/start.log"; then reason=container_start
    fi
    echo "Synthetic stack did not start. Category: $reason."
    exit 1
  fi
  ids=$(docker ps -q --filter "label=com.supabase.cli.project=$project")
  test -n "$ids"
  readarray -t containers <<< "$ids"
  for container in "${containers[@]}"; do [[ "$container" =~ ^[a-f0-9]{12,64}$ ]]; done
  docker inspect --format '{{json .NetworkSettings.Ports}}' "${containers[@]}" |
    jq -sec '[.[] | (. // {}) | to_entries[]? | .value[]?] as $p |
      ($p|any(.HostPort=="54321" and .HostIp=="127.0.0.1")) and ($p|all(.HostIp=="127.0.0.1" or .HostIp=="::1"))' >/dev/null
  if ! cli status -o json >"$stack/status.json" 2>>"$stack/start.log"; then echo "Synthetic local endpoints unavailable."; exit 1; fi
  private_file "$stack/status.json"
)
env -i PATH="$PATH" HOME="$stack/home" node --experimental-strip-types \
  "$workspace/scripts/fixtures/export/v5-signed-stack-acceptance.mjs" "$workspace" "$stack/status.json" "$project" "$mode"
