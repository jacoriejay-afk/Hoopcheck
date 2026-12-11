#!/usr/bin/env bash
set -euo pipefail
helper=$(cd -- "$(dirname -- "$0")" && pwd)/ci-gradle-maven-retry.sh
bash -n "$helper"
fixture=$(mktemp -d)
trap 'rm -rf "$fixture"' EXIT
cd "$fixture"
cat > sleep <<'MOCK'
#!/usr/bin/env bash
printf '%s\n' "$1" >> delays
MOCK
cat > gradle <<'MOCK'
#!/usr/bin/env bash
n=0
[[ ! -f count ]] || read -r n < count
((n+=1))
printf '%s\n' "$n" > count
case "$1" in
  success) exit 0 ;;
  ordinary) exit 7 ;;
  foreign) echo "Could not GET 'https://elsewhere.example/maven2/x'. Received status code 429"; exit 7 ;;
  mixed) echo "Could not GET 'https://repo.maven.apache.org/maven2/x'. Received status code 500"; echo "Could not GET 'https://elsewhere.example/maven2/x'. Received status code 429"; exit 7 ;;
  transient) if (( n > 1 )); then exit 0; fi ;;
esac
echo "Could not GET 'https://repo.maven.apache.org/maven2/x'. Received status code 429 from server: Too Many Requests"
exit 7
MOCK
chmod +x sleep gradle
export PATH="$fixture:$PATH"
for spec in 'success 0 1' 'ordinary 7 1' 'foreign 7 1' 'mixed 7 1' 'transient 0 2' 'persistent 7 3'; do
  read -r mode expected attempts <<< "$spec"
  rm -f count delays
  status=0
  bash "$helper" ./gradle "$mode" > output 2>&1 || status=$?
  [[ $status == "$expected" && $(cat count) == "$attempts" ]]
  case "$attempts" in
    1) [[ ! -e delays ]] ;;
    2) [[ $(cat delays) == 15 ]] ;;
    3) [[ $(cat delays) == $'15\n30' ]] ;;
  esac
  printf '%s: PASS\n' "$mode"
done
