// Metro loads this configuration as CommonJS.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { getSentryExpoConfig } = require("@sentry/react-native/metro");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require("node:path");
const config = getSentryExpoConfig(__dirname);
// Make shared web/mobile source visible to Metro, including top-level copy
// modules. Do not watch the monorepo root or pull in its node_modules.
config.watchFolders = [
  ...(config.watchFolders || []),
  path.resolve(__dirname, "../../lib"),
];
module.exports = config;
