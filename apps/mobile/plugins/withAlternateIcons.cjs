/* eslint-disable @typescript-eslint/no-require-imports -- Expo config plugins run in CommonJS. */
const { withDangerousMod, withInfoPlist, withXcodeProject, IOSConfig } = require("@expo/config-plugins");
const fs = require("node:fs/promises");
const path = require("node:path");

// These opaque 1024px icons are the same files the in-app picker previews.
const icons = ["Blackout","Orange","Whiteout","Gold","Chrome","ElectricBlue","Stealth","Court"];
module.exports = function withAlternateIcons(config) {
  config = withInfoPlist(config, config => {
    const alternates = Object.fromEntries(icons.map(name => [name, { CFBundleIconName: name, CFBundleIconFiles: [name], UIPrerenderedIcon: false }]));
    for (const key of ["CFBundleIcons", "CFBundleIcons~ipad"]) config.modResults[key] = { ...config.modResults[key], CFBundleAlternateIcons: alternates };
    return config;
  });
  config = withXcodeProject(config, config => {
    const configurations = config.modResults.pbxXCBuildConfigurationSection();
    for (const item of Object.values(configurations)) {
      if (item && typeof item === "object" && item.buildSettings?.PRODUCT_NAME) {
        item.buildSettings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = JSON.stringify(icons.join(" "));
        item.buildSettings.ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS = "YES";
      }
    }
    return config;
  });
  return withDangerousMod(config, ["ios", async config => {
    const sourceRoot = IOSConfig.Paths.getSourceRoot(config.modRequest.projectRoot);
    for (const name of icons) {
      const source = path.join(config.modRequest.projectRoot, "assets", "alternate-icons", `${name}.png`);
      const directory = path.join(sourceRoot, "Images.xcassets", `${name}.appiconset`);
      await fs.mkdir(directory, { recursive: true });
      await fs.copyFile(source, path.join(directory, "Icon.png"));
      await fs.writeFile(path.join(directory, "Contents.json"), JSON.stringify({ images: [{ filename: "Icon.png", idiom: "universal", platform: "ios", size: "1024x1024" }], info: { author: "expo", version: 1 } }));
    }
    return config;
  }]);
};
