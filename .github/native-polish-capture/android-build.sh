#!/usr/bin/env bash
set -euo pipefail
test "$(git rev-parse HEAD)" = "$EXPECTED_SHA"
out="$RUNNER_TEMP/hoopcheck-android"; mkdir -p "$out/screens"
git rev-parse HEAD > "$out/screens/source-commit.txt"
node <<'JS'
const fs = require("node:fs");
const input = JSON.parse(fs.readFileSync("app.json","utf8"));
const a = input.expo;
a.android.package = process.env.ANDROID_PREVIEW_PACKAGE;
delete a.android.intentFilters;
a.scheme = "hoopcheck-emulator";
a.updates = { enabled:false, checkAutomatically:"NEVER" };
delete a.extra?.eas;
delete a.runtimeVersion;
fs.writeFileSync("app.json",JSON.stringify(input,null,2));
JS
npm ci --no-audit 2>&1 | tee "$out/npm.log"
npx --no-install expo prebuild --platform android --no-install 2>&1 | tee "$out/prebuild.log"
python3 <<'PY'
from pathlib import Path
p = Path("android/app/build.gradle")
s = p.read_text()
assert s.count("react {") == 1
p.write_text(s.replace("react {", "react {\n    debuggableVariants = []", 1))
PY
gradle_args=(:app:assembleDebug --no-daemon -PreactNativeArchitectures=x86_64)
if ! (cd android && ./gradlew "${gradle_args[@]}") 2>&1 | tee "$out/gradle.log"; then
  grep -Eq 'Could not (find|resolve) com.google.code.gson:gson:2.9.1' "$out/gradle.log"
  cat > "$RUNNER_TEMP/gson-mirror.gradle" <<'GRADLE'
gradle.beforeSettings { settings ->
  def repositories = settings.pluginManagement.repositories
  def alternate = repositories.maven {
    name = "HoopcheckPinnedCentralFallback"
    url = "https://maven-central.storage-download.googleapis.com/maven2/"
    content {
      includeVersion("com.google.code.gson", "gson", "2.9.1")
      includeVersion("com.google.code.gson", "gson-parent", "2.9.1")
      includeVersion("org.sonatype.oss", "oss-parent", "9")
    }
  }
  repositories.remove(alternate)
  repositories.addFirst(alternate)
}
GRADLE
  (cd android && ./gradlew "${gradle_args[@]}" --init-script "$RUNNER_TEMP/gson-mirror.gradle") 2>&1 | tee -a "$out/gradle.log"
fi
apk="$PWD/android/app/build/outputs/apk/debug/app-debug.apk"
test -s "$apk"
unzip -Z1 "$apk" | grep -Fx 'assets/index.android.bundle'
sha256sum "$apk" | cut -d ' ' -f 1 > "$out/screens/apk-sha256.txt"
cp "$apk" "$out/screens/hoopcheck-guest-emulator-debug.apk"
