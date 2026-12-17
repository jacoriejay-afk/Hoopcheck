/* eslint-disable @typescript-eslint/no-require-imports -- Expo config plugins run in CommonJS. */
const { withAndroidStyles } = require("@expo/config-plugins");

module.exports = function withStripeIdentity(config) {
  // Expo's default AppCompat theme is not a Material Components theme.
  return withAndroidStyles(config, config => {
    const appTheme = (config.modResults.resources.style || []).find(style => style.$.name === "AppTheme");
    if (!appTheme) throw new Error("HoopCheck AppTheme is missing");
    appTheme.$.parent = "Theme.MaterialComponents.DayNight.NoActionBar";
    return config;
  });
};
