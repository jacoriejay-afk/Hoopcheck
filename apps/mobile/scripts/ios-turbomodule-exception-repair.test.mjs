import assert from "node:assert/strict";
import { test } from "node:test";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
const require = createRequire(import.meta.url);
const { repairSource, repairPodfile } = require("../plugins/withIosTurboModuleExceptionRepair.cjs");
const read = p => readFileSync(new URL(p, import.meta.url), "utf8");
test("SDK 54 builds patched React Native core from source, not its prebuilt framework", () => {
  const plugin = read("../plugins/withIosTurboModuleExceptionRepair.cjs");
  assert.match(read("../app.config.js"), /withIosTurboModuleExceptionRepair\.cjs/);
  assert.match(plugin, /"ios\.buildReactNativeFromSource"\] = "true"/);
  assert.match(plugin, /RCT_USE_PREBUILT_RNCORE/);
  assert.match(plugin, /RCT_USE_RN_DEP/);
});
test("0.81.5 async void exception repair is scoped, idempotent and preserves synchronous conversion", () => {
  const pkg = require.resolve("react-native/package.json");
  const native = readFileSync(join(dirname(pkg), "ReactCommon/react/nativemodule/core/platform/ios/ReactCommon/RCTTurboModule.mm"), "utf8");
  const repaired = repairSource(native);
  assert.equal(repairSource(repaired), repaired);
  const first = repaired.indexOf("void ObjCTurboModule::performVoidMethodInvocation(");
  const last = repaired.indexOf("jsi::Value ObjCTurboModule::convertReturnIdToJSIValue(", first);
  const section = repaired.slice(first,last);
  assert.match(section, /if \(!shouldVoidMethodsExecuteSync_\) \{[\s\S]*?@throw exception;[\s\S]*?throw convertNSExceptionToJSError/);
  assert.match(section, /@finally \{\s*\[retainedObjectsForInvocation removeAllObjects\]/);
  assert.equal(repaired.slice(0,first), native.slice(0,native.indexOf("void ObjCTurboModule::performVoidMethodInvocation(")));
  assert.throws(() => repairSource("unsupported"), /Unexpected/);
});
test("iOS source build applies the scoped fmt 11.0.2 fix idempotently", () => {
  const fixture = ["target 'HoopCheck' do", "  post_install do |installer|", "    react_native_post_install(installer)", "  end", "end"].join("\n");
  const updated = repairPodfile(fixture);
  assert.equal(repairPodfile(updated), updated);
  assert.match(updated, /__apple_build_version__\) && \(__apple_build_version__ < 14000029L \|\| __clang_major__ >= 21\)/);
  assert.match(updated, /sandbox\.pod_dir\('fmt'\)\.join\('include', 'fmt', 'base\.h'\)/);
  assert.equal(updated.split("react_native_post_install(installer)").length, 2);
  assert.throws(() => repairPodfile(fixture.replace("post_install", "other")), /Expected one/);
  assert.throws(() => repairPodfile(fixture + "\n" + fixture), /Expected one/);
});
