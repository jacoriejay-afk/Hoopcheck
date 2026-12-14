#!/usr/bin/env bash
set -euo pipefail
out=/tmp/hoopcheck-glass-ios
mkdir -p "$out/screens"
test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"
xcodebuild -version | tee "$out/xcode.txt"
xcrun simctl list devices available --json > "$out/devices.json"
readarray_compatible=$(python3 - "$out/devices.json" <<'PY'
import json, sys
devices = json.load(open(sys.argv[1]))["devices"]
phones = [(runtime, item) for runtime, items in devices.items() if "iOS-26-" in runtime
          for item in items if item.get("isAvailable", False) and item["name"].startswith("iPhone")]
if not phones:
    sys.exit("This review requires an available iOS 26 iPhone simulator.")
runtime, selected = max(phones, key=lambda pair: (tuple(int(x) for x in pair[0].split("iOS-")[1].split("-")), "Pro" in pair[1]["name"], pair[1]["name"]))
print(selected["udid"])
PY
)
device="$readarray_compatible"
current=$(xcrun simctl list devices booted --json | python3 -c 'import json,sys; print("yes" if any(d["udid"]==sys.argv[1] for group in json.load(sys.stdin)["devices"].values() for d in group) else "no")' "$device")
if [[ "$current" != "yes" ]]; then xcrun simctl boot "$device"; fi
python3 scripts/ios-passport-smoke/run-bounded-xctest.py --log "$out/boot.log" --timeout-seconds 420 -- xcrun simctl bootstatus "$device" -b
xcrun simctl status_bar "$device" override --time "9:41" --dataNetwork wifi --wifiMode active --wifiBars 3 --cellularMode active --cellularBars 4 --batteryState discharging --batteryLevel 100 || echo "Simulator status-bar styling is unavailable; continuing with native captures."
xcrun simctl ui "$device" appearance light
ruby scripts/ios-glass-preview/add-ui-test.rb
# A clean native Release build can take 35–40 minutes. Give XCUI its own
# deadline so a healthy compile cannot consume the screenshot window.
build_args=(-workspace ios/HoopCheck.xcworkspace -scheme HoopCheck
  -configuration Release -sdk iphonesimulator -destination "id=$device"
  -derivedDataPath "$out/derived" CODE_SIGNING_ALLOWED=NO COMPILER_INDEX_STORE_ENABLE=NO)
if ! python3 scripts/ios-passport-smoke/run-bounded-xctest.py \
  --log "$out/workflow-build.log" --timeout-seconds 2700 -- \
  xcodebuild build-for-testing "${build_args[@]}"; then
  tail -100 "$out/workflow-build.log"
  exit 1
fi

recording=""
stop_recording() {
  if [[ -n "$recording" ]]; then
    kill -INT "$recording" 2>/dev/null || true
    wait "$recording" 2>/dev/null || true
    recording=""
  fi
}
trap stop_recording EXIT
for mode in light dark; do
  if [[ "$mode" == dark ]]; then
    xcrun simctl uninstall "$device" online.hoopcheck.app
  fi
  xcrun simctl ui "$device" appearance "$mode"
  dir="$out/screens/$mode"
  mkdir -p "$dir"
  xcrun simctl ui "$device" appearance | tee "$dir/os-appearance.txt"
  grep -iq "$mode" "$dir/os-appearance.txt"
  if [[ "$mode" == dark ]]; then
    xcrun simctl io "$device" recordVideo --codec=h264 "$out/dark-guest-appearance.mp4" > "$out/recording.log" 2>&1 &
    recording=$!
  fi
  python3 scripts/ios-passport-smoke/run-bounded-xctest.py \
    --log "$out/workflow-test-$mode.log" --timeout-seconds 540 -- \
    xcodebuild test-without-building "${build_args[@]}" -parallel-testing-enabled NO \
    -resultBundlePath "$out/$mode.xcresult" -only-testing:GlassPreviewUITests
  stop_recording
  grep -Eq 'Executed 1 test, with 0 failures' "$out/workflow-test-$mode.log"
  xcrun xcresulttool export attachments --path "$out/$mode.xcresult" --output-path "$dir"
  for marker in 01-HoopCheck-iOS-Welcome 02-HoopCheck-iOS-Tinted-Glass 03-HoopCheck-iOS-Clear-Glass 04-HoopCheck-iOS-Solid-Fallback; do
    grep -Fq "$marker" "$dir/manifest.json"
  done
  if [[ "$mode" == dark ]] && [[ -s "$out/dark-guest-appearance.mp4" ]]; then
    mkdir -p "$out/pending-video-validation"
    cp "$out/dark-guest-appearance.mp4" "$out/pending-video-validation/iOS-dark-guest-appearance.mp4"
    git rev-parse HEAD > "$out/pending-video-validation/source-commit.txt"
    printf '%s\n' 'Raw native guest Appearance recording. Pending local stream/scene validation; not for publication.' > "$out/pending-video-validation/capture-mode.txt"
  fi
done
git rev-parse HEAD > "$out/screens/source-commit.txt"
printf '%s\n' 'iOS 26 unsigned native simulator; guest only, isolated guest storage and no production endpoints, no OTA. Not TestFlight, signed-in, or physical-device/haptics acceptance.' > "$out/screens/capture-mode.txt"
