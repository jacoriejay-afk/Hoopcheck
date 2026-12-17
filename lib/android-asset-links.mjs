// Use the verified Google Play app-signing certificate, not the upload key.
const fingerprintPattern = /^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/;

export function androidAssetLinks(enabled, value) {
  if (enabled !== "true" || typeof value !== "string") return null;
  const fingerprint = value.trim().toUpperCase();
  if (!fingerprintPattern.test(fingerprint)) return null;
  return [{
    relation: ["delegate_permission/common.handle_all_urls"],
    target: {
      namespace: "android_app",
      package_name: "online.hoopcheck.app",
      sha256_cert_fingerprints: [fingerprint],
    },
  }];
}
