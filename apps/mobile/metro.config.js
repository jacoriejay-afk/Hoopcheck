// Metro loads this configuration as CommonJS.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { getSentryExpoConfig } = require("@sentry/react-native/metro");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require("node:path");
const config = getSentryExpoConfig(__dirname);
// Watch the shared lib directory, including root-level localization catalogs.
// Do not watch the repository root or its node_modules: native dependencies
// must continue to come from the mobile project. Metro only bundles imports.
config.watchFolders = [
  ...(config.watchFolders || []),
  path.resolve(__dirname, "../../lib"),
];
module.exports = config;
