#!/usr/bin/env bash
set -euo pipefail
out="$RUNNER_TEMP/hoopcheck-android"; pkg="$ANDROID_PREVIEW_PACKAGE"
test -e /dev/kvm
sudo chmod a+rw /dev/kvm
image='system-images;android-35;google_apis;x86_64'
sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-/usr/local/lib/android/sdk}}"
test -d "$sdk"
export ANDROID_HOME="$sdk" ANDROID_SDK_ROOT="$sdk"
export PATH="$sdk/platform-tools:$PATH"
command -v adb
tool_dir=
for candidate in "$sdk/cmdline-tools/latest/bin" "$sdk"/cmdline-tools/*/bin "$sdk/tools/bin"; do
  if [[ -x "$candidate/sdkmanager" && -x "$candidate/avdmanager" ]]; then tool_dir="$candidate"; break; fi
done
test -n "$tool_dir" || { echo "Android SDK cmdline-tools missing in $sdk"; exit 1; }
"$tool_dir/sdkmanager" --sdk_root="$sdk" emulator "$image" 2>&1 | tee "$out/sdk.log"
# Both Java CLI tools and the emulator use one disposable absolute AVD home.
export ANDROID_USER_HOME="$out/android-user"
export ANDROID_EMULATOR_HOME="$ANDROID_USER_HOME"
export ANDROID_AVD_HOME="$ANDROID_USER_HOME/avd"
unset ANDROID_SDK_HOME
mkdir -p "$ANDROID_AVD_HOME"
name=hoopcheck-preview
avd_path="$ANDROID_AVD_HOME/$name.avd"
emulator="$sdk/emulator/emulator"
test -x "$emulator"
printf 'no\n' > "$out/avd-hardware-answer.txt"
timeout 120 "$tool_dir/avdmanager" create avd --force -n "$name" -k "$image" -p "$avd_path" < "$out/avd-hardware-answer.txt" 2>&1 | tee "$out/avd.log"
test -s "$avd_path/config.ini" || { find "$ANDROID_USER_HOME" -maxdepth 3 -print; exit 1; }
# Some CLI revisions write their registration under a different home.
# Register only the already-created config, with its known absolute path.
if ! test -s "$ANDROID_AVD_HOME/$name.ini"; then
  printf 'avd.ini.encoding=UTF-8\npath=%s\ntarget=android-35\n' "$avd_path" > "$ANDROID_AVD_HOME/$name.ini"
fi
grep -Fx "path=$avd_path" "$ANDROID_AVD_HOME/$name.ini"
"$emulator" -list-avds 2>&1 | tee "$out/avd-list.log"
grep -Fx "$name" "$out/avd-list.log"
"$emulator" -avd "$name" -port 5554 -no-window -no-audio -no-snapshot -gpu swiftshader_indirect > "$out/emulator.log" 2>&1 &
pid=$!
on_exit() {
  timeout 15 adb logcat -d -s AndroidRuntime ReactNativeJS > "$out/app.log" 2>&1 || true
  kill "$pid" 2>/dev/null || true
}
trap on_exit EXIT
fail_boot() {
  echo "$1"
  adb devices -l || true
  tail -120 "$out/emulator.log" || true
  exit 1
}
deadline=$((SECONDS+360))
while [[ "$SECONDS" -lt "$deadline" ]]; do
  kill -0 "$pid" 2>/dev/null || fail_boot 'Emulator exited before adb was ready.'
  if [[ "$(timeout 5 adb get-state 2>/dev/null || true)" == device ]]; then break; fi
  sleep 2
done
[[ "$(timeout 5 adb get-state 2>/dev/null || true)" == device ]] || fail_boot 'Timed out waiting for adb emulator device.'
deadline=$((SECONDS+300))
while [[ "$SECONDS" -lt "$deadline" ]]; do
  kill -0 "$pid" 2>/dev/null || fail_boot 'Emulator exited while booting Android.'
  if [[ "$(timeout 5 adb shell getprop sys.boot_completed | tr -d '\r' || true)" == 1 ]]; then break; fi
  sleep 2
done
[[ "$(timeout 5 adb shell getprop sys.boot_completed | tr -d '\r' || true)" == 1 ]] || fail_boot 'adb connected, but Android did not finish booting.'
adb shell cmd connectivity airplane-mode enable
adb shell svc wifi disable
adb shell svc data disable
test "$(adb shell settings get global airplane_mode_on | tr -d '\r')" = 1
adb shell input keyevent KEYCODE_WAKEUP
adb shell wm dismiss-keyguard
adb install "$out/screens/hoopcheck-guest-emulator-debug.apk" 2>&1 | tee "$out/install.log"
test "$(cat "$out/screens/source-commit.txt")" = "$EXPECTED_SHA"
printf '%s  %s\n' "$(cat "$out/screens/apk-sha256.txt")" "$out/screens/hoopcheck-guest-emulator-debug.apk" | sha256sum --check
adb shell wm size 720x1600
adb shell wm density 320
adb shell wm size > "$out/screens/compact-display.txt"
adb shell wm density >> "$out/screens/compact-display.txt"
grep -Fq 'Override size: 720x1600' "$out/screens/compact-display.txt"
grep -Fq 'Override density: 320' "$out/screens/compact-display.txt"
tap_label() {
  local label="$1" mode="$2"
  local pos
  pos="$(python3 - "$out/window-$mode.log" "$pkg" "$label" <<'PY'
import sys,re,xml.etree.ElementTree as ET
file,pkg,label=sys.argv[1:]
for n in ET.parse(file).iter('node'):
    if n.get('package')==pkg and n.get('clickable')=='true' and label in (n.get('text','').strip().lower(), n.get('content-desc','').strip().lower()):
        m=re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", n.get('bounds',''))
        if m:
            x1,y1,x2,y2=map(int,m.groups())
            if x2>x1 and y2>y1:
                print((x1+x2)//2,(y1+y2)//2)
                sys.exit(0)
sys.exit('Confirmed native touch target missing: '+label)
PY
)"
  read -r x y <<<"$pos"
  adb shell input tap "$x" "$y"
}
verify_appearance() {
  local mode="$1"
  for _ in {1..12}; do
    adb shell rm -f /sdcard/hoopcheck-appearance.xml
    timeout 8 adb shell uiautomator dump /sdcard/hoopcheck-appearance.xml >/dev/null || true
    adb exec-out cat /sdcard/hoopcheck-appearance.xml > "$out/appearance-$mode.log" || true
    if python3 - "$out/appearance-$mode.log" "$pkg" <<'PY'
import sys,xml.etree.ElementTree as ET
try:
    nodes=[x for x in ET.parse(sys.argv[1]).iter('node') if x.get('package')==sys.argv[2]]
except (ET.ParseError,FileNotFoundError):
    nodes=[]
labels=' '.join(f"{x.get('text','')} {x.get('content-desc','')} {x.get('resource-id','')}" for x in nodes).lower()
sys.exit(0 if 'appearance-glass-solid' in labels or ('liquid glass' in labels and 'solid' in labels) else 1)
PY
    then return 0; fi
    sleep 1
  done
  echo 'Native Appearance markers not confirmed.'
  return 1
}

for mode in light dark; do
  if [[ "$mode" == dark ]]; then night=yes; else night=no; fi
  adb shell cmd uimode night "$night"
  adb shell am force-stop "$pkg"
  # ActivityManager's -W window can expire after React Native bootstraps but
  # before the first frame. The asserted native Welcome UI is the readiness gate.
  adb shell am start -n "$pkg/.MainActivity" 2>&1 | tee "$out/start-$mode.log"
  if grep -Ei '(^Error|Exception|Permission Denial)' "$out/start-$mode.log"; then exit 1; fi
  ready=false
  skipped=false
  for tick in {1..28}; do
    adb shell rm -f /sdcard/hoopcheck-window.xml
    adb shell uiautomator dump /sdcard/hoopcheck-window.xml >/dev/null || true
    adb exec-out cat /sdcard/hoopcheck-window.xml >"$out/window-$mode.log" || true
    state="$(python3 - "$out/window-$mode.log" "$pkg" <<'PYUI'
import re, sys, xml.etree.ElementTree as ET
try:
    nodes = [x.attrib for x in ET.parse(sys.argv[1]).iter("node") if x.get("package") == sys.argv[2]]
except ET.ParseError:
    nodes = []
labels = [(x.get("text","").strip().lower(), x.get("content-desc","").strip().lower(), x) for x in nodes]
if any("appearance" in (t,d) or x.get("resource-id","").endswith("welcome-appearance") for t,d,x in labels):
    # Guest title is a better compact-screen marker than a CTA that can lie below fold.
    if any("welcome to hoopcheck" in {t,d} or x.get("resource-id","").endswith("guest-welcome-glass") for t,d,x in labels):
        print("ready")
        sys.exit()
for t,d,node in labels:
    if "skip" in (t,d):
        bounds = re.fullmatch(r"\[(\d+),(\d+)\]\[(\d+),(\d+)\]", node.get("bounds",""))
        if bounds:
            x1,y1,x2,y2 = map(int,bounds.groups())
            if x2>x1 and y2>y1: print("skip", (x1+x2)//2, (y1+y2)//2)
            break
PYUI
)"
    if [[ "$state" == ready ]]; then ready=true; break; fi
    if [[ "$state" == "skip "* && "$skipped" == false ]]; then
      read -r _ x y <<<"$state"
      adb shell input tap "$x" "$y"
      skipped=true
    fi
    sleep 2
  done
  if [[ "$ready" != true ]]; then
    adb shell dumpsys activity activities > "$out/activity-$mode.log" || true
    adb shell dumpsys window windows > "$out/window-server-$mode.log" || true
    adb exec-out screencap -p > "$out/diagnostic-not-confirmed-$mode.png" || true
    echo "Native Welcome markers not confirmed in $mode; not a capture."
    exit 1
  fi
  adb exec-out screencap -p > "$out/screens/Android-compact-$mode-welcome.png"
  tap_label appearance "$mode"
  verify_appearance "$mode"
  adb exec-out screencap -p > "$out/screens/Android-compact-$mode-appearance.png"
  adb shell input keyevent KEYCODE_BACK
done
# Publish optional movie only after real target transitions and codec validation.
if command -v adb >/dev/null; then
  set +e
  (
  set -euo pipefail
  adb shell rm -f /sdcard/hoopcheck-polish.mp4
  timeout 34 adb shell screenrecord --time-limit 24 /sdcard/hoopcheck-polish.mp4 > "$out/record.log" 2>&1 &
  rec=$!
  sleep 2
  kill -0 "$rec"
  adb shell input swipe 360 1230 360 430 500
  sleep 1
  adb shell input swipe 360 430 360 1230 500
  sleep 1
  tap_label appearance dark
  verify_appearance dark
  adb shell input keyevent KEYCODE_BACK
  wait "$rec"
  adb pull /sdcard/hoopcheck-polish.mp4 "$out/recorded.mp4"
  test "$(wc -c < "$out/recorded.mp4")" -gt 10000
  if command -v ffprobe >/dev/null && command -v ffmpeg >/dev/null &&
    ffprobe -v error -select_streams v:0 -show_entries stream=codec_name,duration -of json "$out/recorded.mp4" |
      python3 -c 'import json,sys; v=json.load(sys.stdin)["streams"]; assert len(v)==1 and v[0]["codec_name"]=="h264" and 12<=float(v[0]["duration"])<=25' &&
    ffmpeg -v error -xerror -i "$out/recorded.mp4" -f null -; then
    mv "$out/recorded.mp4" "$out/screens/Android-compact-dark-welcome-appearance.mp4"
  else
    mkdir -p "$out/pending-video-validation"
    mv "$out/recorded.mp4" "$out/pending-video-validation/Android-compact-dark-welcome-appearance.mp4"
    cp "$out/screens/source-commit.txt" "$out/pending-video-validation/"
    printf '%s\n' 'Raw native guest Appearance recording. Pending local stream/scene validation; not for publication.' > "$out/pending-video-validation/capture-mode.txt"
  fi
  )
  result=$?
  set -e
  if (( result != 0 )); then
    printf '%s\n' 'Optional recording unverified; no movie is included.' > "$out/screens/recording-status.txt"
  fi
else
  printf '%s\n' 'Optional recording not attempted: adb unavailable.' > "$out/screens/recording-status.txt"
fi
printf '%s\n' 'Android API 35 x86_64; 360dp guest viewport. Offline and isolated debug APK with embedded bundle, not physical device, signed-in or haptics evidence.' > "$out/screens/capture-mode.txt"
