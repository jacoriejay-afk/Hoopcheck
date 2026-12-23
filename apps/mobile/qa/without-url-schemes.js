const { withInfoPlist, withEntitlementsPlist } = require("expo/config-plugins");
// StoreKit QA has no production URL, Sign-In, push, or other app capabilities.
module.exports = (config) => {
  if (config.ios?.infoPlist?.HoopcheckAppleSandboxDeviceQA !== true ||
      process.env.EXPO_NO_CAPABILITY_SYNC !== "1") {
    throw Error("QA-only metadata removal requires marker and disabled capability sync");
  }
  config = withInfoPlist(config, (mod) => {
    if (mod.modResults.HoopcheckAppleSandboxDeviceQA !== true) {
      throw Error("QA-only URL registration removal requires native marker");
    }
    delete mod.modResults.CFBundleURLTypes;
    // No notification, audio, location, or fetch background modes in billing QA.
    delete mod.modResults.UIBackgroundModes;
    return mod;
  });
  return withEntitlementsPlist(config, (mod) => {
    // Only the ad hoc signing process may grant its required signing entitlements.
    // StoreKit needs no explicit app capability entitlement.
    mod.modResults = {};
    return mod;
  });
};
