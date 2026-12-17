/* eslint-disable @typescript-eslint/no-require-imports -- Expo config plugin. */
const { withPodfileProperties, withDangerousMod } = require("@expo/config-plugins");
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
function withRepair(config) {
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
