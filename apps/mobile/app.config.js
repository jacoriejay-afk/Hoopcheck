function canonicalOrigin(value) {
  if (typeof value !== "string") return null;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && (value === parsed.origin || value === parsed.origin + "/") ? parsed.origin : null;
  } catch { return null; }
}
function assertPrivatePreview(env) {
  if (env.HOOPCHECK_PRIVATE_BUILD !== "true" && !["build25-private-ios", "build25-private-android"].includes(env.EAS_BUILD_PROFILE)) return;
  if (env.EXPO_PUBLIC_HOOPCHECK_PLAY_PRODUCTION_ENABLED === "true") throw Error("Private Build 25 cannot enable production Play Billing.");
  const database = canonicalOrigin(env.EXPO_PUBLIC_SUPABASE_URL);
  const api = canonicalOrigin(env.EXPO_PUBLIC_HOOPCHECK_API_URL);
  if (!database || !/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(database) ||
      database === "https://ucbdceaieyenljcwlhnj.supabase.co" ||
      database !== canonicalOrigin(env.HOOPCHECK_APPROVED_PREVIEW_SUPABASE_ORIGIN) ||
      !api || api === database || new URL(api).hostname.endsWith(".supabase.co") ||
      /(^|\.)hoopcheck\.online$/i.test(new URL(api).hostname) ||
      api !== canonicalOrigin(env.HOOPCHECK_APPROVED_PREVIEW_API_ORIGIN)) {
    throw Error("Build 25 private profiles require approved isolated Supabase and API origins.");
  }
}
function appleSandboxDeviceConfig(env) {
  if (env.HOOPCHECK_APPLE_SANDBOX_DEVICE !== "true") return false;
  if (env.EAS_BUILD || env.EAS_BUILD_PROFILE || env.VERCEL_ENV || env.VERCEL_TARGET_ENV) {
    throw Error("Apple Sandbox device QA is local Xcode only.");
  }
  const database = canonicalOrigin(env.EXPO_PUBLIC_SUPABASE_URL);
  const api = canonicalOrigin(env.EXPO_PUBLIC_HOOPCHECK_API_URL);
  if (database !== "https://oibsppyngtbfaitlxlvl.supabase.co" ||
      !api || api.endsWith(".supabase.co") ||
      /(^|\.)hoopcheck\.online$/i.test(new URL(api).hostname) ||
      api === "https://hoopcheck-nine.vercel.app" ||
      api !== canonicalOrigin(env.HOOPCHECK_APPROVED_APPLE_SANDBOX_API_ORIGIN)) {
    throw Error("Apple Sandbox device QA requires the exact Test database and an approved isolated API origin.");
  }
  return true;
}
module.exports = ({ config }) => {
  assertPrivatePreview(process.env);
  const appleSandboxDevice = appleSandboxDeviceConfig(process.env);
  return ({
  ...config,
  ...(appleSandboxDevice ? { updates: { ...config.updates, enabled: false } } : {}),
  ios: { ...config.ios, infoPlist: { ...config.ios?.infoPlist, ITSAppUsesNonExemptEncryption: false, HoopcheckPublicSystemLinksEnabled: process.env.EXPO_PUBLIC_HOOPCHECK_SYSTEM_LINKS_ENABLED === "true" } },
  plugins: [
    ...config.plugins,
    "./plugins/withAlternateIcons.cjs",
    "./plugins/withIosTurboModuleExceptionRepair.cjs",
    ["@sentry/react-native/expo", {
      url: "https://sentry.io/",
      organization: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
    }],
  ],
  });
};
