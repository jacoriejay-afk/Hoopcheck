// Acceptance builds must never silently fall back to the public API or select an
// unapproved database. This is a build-time check, not server authorization.
function validateAcceptanceTargets(env) {
  if (env.EAS_BUILD_PROFILE !== "build24-acceptance" && env.HOOPCHECK_ACCEPTANCE_BUILD !== "1") return;
  function origin(name) {
    const value = env[name]?.trim();
    let url;
    try { url = new URL(value); } catch { throw Error(`Missing or invalid ${name}`); }
    if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash || url.port)
      throw Error(`Invalid HTTPS origin for ${name}`);
    return url.origin;
  }
  const api = origin("EXPO_PUBLIC_HOOPCHECK_API_URL");
  const database = origin("EXPO_PUBLIC_SUPABASE_URL");
  if (api !== origin("HOOPCHECK_ACCEPTANCE_API_ORIGIN")) throw Error("Acceptance API target mismatch");
  if (database !== origin("HOOPCHECK_ACCEPTANCE_SUPABASE_ORIGIN")) throw Error("Acceptance database target mismatch");
  if (["hoopcheck.online", "www.hoopcheck.online"].includes(new URL(api).hostname.replace(/\.$/, "")))
    throw Error("Acceptance build cannot use the public HoopCheck API");
  const key = env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim() || "";
  let publicKey = /^sb_publishable_[A-Za-z0-9_-]+$/.test(key);
  if (!publicKey && key.split(".").length === 3) {
    try {
      const claims = JSON.parse(Buffer.from(key.split(".")[1], "base64url").toString("utf8"));
      publicKey = claims.role === "anon" && typeof claims.ref === "string" && new URL(database).hostname === `${claims.ref}.supabase.co`;
    } catch { /* malformed or non-public key */ }
  }
  if (!publicKey) throw Error("Acceptance build requires a public Supabase key");
}

module.exports = ({ config }) => {
  validateAcceptanceTargets(process.env);
  return ({
  ...config,
  ios: { ...config.ios, infoPlist: { ...config.ios?.infoPlist, ITSAppUsesNonExemptEncryption: false, HoopcheckPublicSystemLinksEnabled: process.env.EXPO_PUBLIC_HOOPCHECK_SYSTEM_LINKS_ENABLED === "true" } },
  plugins: [
    ...config.plugins,
    "./plugins/withAlternateIcons.cjs",
    ["@sentry/react-native/expo", {
      url: "https://sentry.io/",
      organization: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
    }],
  ],
  });
};
