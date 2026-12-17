// Metro loads this configuration as CommonJS.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { getSentryExpoConfig } = require("@sentry/react-native/metro");
// eslint-disable-next-line @typescript-eslint/no-require-imports
const path = require("node:path");
const config = getSentryExpoConfig(__dirname);
// Share platform-neutral modules without loading alternate React/native dependency copies.
config.watchFolders = [
  ...(config.watchFolders || []),
  path.resolve(__dirname, "../../lib/alerts"),
  path.resolve(__dirname, "../../lib/admin-ops"),
  path.resolve(__dirname, "../../lib/admin-health"),
  path.resolve(__dirname, "../../lib/auth"),
  path.resolve(__dirname, "../../lib/mobile-copy"),
  path.resolve(__dirname, "../../lib/billing"),
  path.resolve(__dirname, "../../lib/pre-sign"),
  path.resolve(__dirname, "../../lib/coach-placement"),
  path.resolve(__dirname, "../../lib/player-market"),
  path.resolve(__dirname, "../../lib/hoopreels"),
  path.resolve(__dirname, "../../lib/hoopfeed"),
  path.resolve(__dirname, "../../lib/hoopgroups"),
  path.resolve(__dirname, "../../lib/social"),
  path.resolve(__dirname, "../../lib/team-hq"),
  path.resolve(__dirname, "../../lib/security"),
  path.resolve(__dirname, "../../lib/career"),
  path.resolve(__dirname, "../../lib/achievements"),
  path.resolve(__dirname, "../../lib/directory"),
  path.resolve(__dirname, "../../lib/game-schedule"),
  path.resolve(__dirname, "../../lib/share-card"),
];
module.exports = config;
