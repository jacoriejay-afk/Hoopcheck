#!/usr/bin/env bash
set -euo pipefail
out=/tmp/hoopcheck-glass-ios
mkdir -p "$out/screens"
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
# React Native now compiles from source for the crash repair. Give that
# cold build its own bounded window without changing the XCUI deadline.
build_args=(-workspace ios/HoopCheck.xcworkspace -scheme HoopCheck
  -configuration Release -sdk iphonesimulator -destination "id=$device"
  -derivedDataPath "$out/derived" CODE_SIGNING_ALLOWED=NO COMPILER_INDEX_STORE_ENABLE=NO)
if ! python3 scripts/ios-passport-smoke/run-bounded-xctest.py \
  --log "$out/workflow-build.log" --timeout-seconds 3900 -- \
  xcodebuild build-for-testing "${build_args[@]}"; then
  tail -100 "$out/workflow-build.log"
  exit 1
fi
if ! python3 scripts/ios-passport-smoke/run-bounded-xctest.py \
  --log "$out/workflow-test.log" --timeout-seconds 540 -- \
  xcodebuild test-without-building "${build_args[@]}" \
  -parallel-testing-enabled NO -resultBundlePath "$out/Test.xcresult" \
  -only-testing:GlassPreviewUITests; then
  mkdir -p "$out/diagnostics"
  if [[ -d "$out/Test.xcresult" ]]; then
    xcrun xcresulttool export attachments --path "$out/Test.xcresult" --output-path "$out/diagnostics" || true
  fi
  xcrun simctl spawn "$device" log show --last 5m --style compact --predicate 'process == "HoopCheck" OR eventMessage CONTAINS[c] "online.hoopcheck.app"' > "$out/simulator.log" || true
  git rev-parse HEAD > "$out/diagnostics/source-commit.txt"
  tail -160 "$out/workflow-test.log"
  exit 1
fi
grep -Eq 'Executed 1 test, with 0 failures' "$out/workflow-test.log"
xcrun xcresulttool export attachments --path "$out/Test.xcresult" --output-path "$out/screens"
git rev-parse HEAD > "$out/screens/source-commit.txt"
