const { withInfoPlist } = require("expo/config-plugins");
module.exports = (config) => withInfoPlist(config, (mod) => {
  if (mod.modResults.HoopcheckAppleSandboxDeviceQA !== true) {
    throw Error("QA-only URL registration removal requires native marker");
  }
  delete mod.modResults.CFBundleURLTypes;
  return mod;
});
