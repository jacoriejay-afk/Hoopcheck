/* eslint-disable @typescript-eslint/no-require-imports -- Expo config plugin. */
const { withPodfile, withPodfileProperties, withDangerousMod } = require("@expo/config-plugins");
const fs = require("node:fs");
const path = require("node:path");

// Adapt react/react-native#56265 to 0.81.5: unlike current upstream,
// this version also supports synchronous void methods. Preserve their behavior.
const start = "void ObjCTurboModule::performVoidMethodInvocation(";
const end = "jsi::Value ObjCTurboModule::convertReturnIdToJSIValue(";
const oldCatch = "throw convertNSExceptionToJSError(runtime, exception, std::string{moduleName}, methodNameStr);";
const marker = "HOOPCHECK_ASYNC_VOID_EXCEPTION_REPAIR";
const replacement = [
  "// " + marker + ": no JSI access on the native invoker queue.",
  "if (!shouldVoidMethodsExecuteSync_) {",
  '  NSLog(@"[HoopCheck native exception] module=%s method=%s type=%@", moduleName, methodNameStr.c_str(), exception.name);',
  "  @throw exception;",
  "}",
  oldCatch,
].join("\n      ");

function repairSource(source) {
  const first = source.indexOf(start);
  const last = source.indexOf(end, first);
  if (first < 0 || last < 0) throw Error("Unexpected React Native void invocation layout");
  const section = source.slice(first, last);
  if (section.includes(marker)) {
    if (!section.includes(replacement)) throw Error("Unexpected existing HoopCheck native repair");
    return source;
  }
  if (!section.includes("if (shouldVoidMethodsExecuteSync_)") || section.split(oldCatch).length !== 2) {
    throw Error("React Native void invocation changed; review upstream before building");
  }
  return source.slice(0, first) + section.replace(oldCatch, replacement) + source.slice(last);
}
// fmt 11.0.2 (pinned by RN 0.81.5) fails its consteval checks with Apple
// Clang 21+. The CocoaPods materialization is the common path for CI and EAS.
const podfileAnchor = "post_install do |installer|";
const fmtCompatibility = [
  "    # HOOPCHECK_FMT_APPLE_CLANG_21",
  "    fmt_base = installer.sandbox.pod_dir('fmt').join('include', 'fmt', 'base.h')",
  "    fmt_original = '#elif defined(__apple_build_version__) && __apple_build_version__ < 14000029L'",
  "    fmt_compatible = '#elif defined(__apple_build_version__) && (__apple_build_version__ < 14000029L || __clang_major__ >= 21)'",
  "    fmt_source = File.binread(fmt_base)",
  "    if fmt_source.scan(fmt_compatible).size != 1",
  "      raise 'Unexpected fmt source; review the Apple Clang compatibility fix' unless fmt_source.scan(fmt_original).size == 1",
  "      fmt_mode = File.stat(fmt_base).mode & 0o777",
  "      begin",
  "        File.chmod(fmt_mode | 0o200, fmt_base) unless File.writable?(fmt_base)",
  "        File.binwrite(fmt_base, fmt_source.sub(fmt_original, fmt_compatible))",
  "      ensure",
  "        File.chmod(fmt_mode, fmt_base)",
  "      end",
  "    end",
].join("\n");

function repairPodfile(source) {
  if (source.includes("HOOPCHECK_FMT_APPLE_CLANG_21")) {
    if (!source.includes(fmtCompatibility)) throw Error("Unexpected existing HoopCheck fmt compatibility fix");
    return source;
  }
  if (source.split(podfileAnchor).length !== 2) throw Error("Expected one iOS CocoaPods post_install hook");
  return source.replace(podfileAnchor, podfileAnchor + "\n" + fmtCompatibility);
}

function withRepair(config) {
  config = withPodfile(config, config => {
    config.modResults.contents = repairPodfile(config.modResults.contents);
    return config;
  });
  config = withPodfileProperties(config, config => {
    // SDK 54 normally links a precompiled React.xcframework; that would bypass this repair.
    config.modResults["ios.buildReactNativeFromSource"] = "true";
    return config;
  });
  return withDangerousMod(config, ["ios", async config => {
    if (process.env.RCT_USE_PREBUILT_RNCORE === "1" || process.env.RCT_USE_RN_DEP === "1") {
      throw Error("Prebuilt React Native override would bypass the iOS source repair");
    }
    const pkg = require.resolve("react-native/package.json", { paths: [config.modRequest.projectRoot] });
    if (JSON.parse(fs.readFileSync(pkg, "utf8")).version !== "0.81.5") {
      throw Error("Review iOS TurboModule repair before changing React Native version");
    }
    const filename = path.join(path.dirname(pkg), "ReactCommon/react/nativemodule/core/platform/ios/ReactCommon/RCTTurboModule.mm");
    const original = fs.readFileSync(filename, "utf8");
    const repaired = repairSource(original);
    if (original !== repaired) fs.writeFileSync(filename, repaired);
    console.log("[HoopCheck] verified React Native 0.81.5 async void exception source repair");
    return config;
  }]);
}
module.exports = withRepair;
module.exports.repairSource = repairSource;
module.exports.repairPodfile = repairPodfile;
