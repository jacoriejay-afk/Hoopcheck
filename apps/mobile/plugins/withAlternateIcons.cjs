/* eslint-disable @typescript-eslint/no-require-imports -- Expo config plugins run in CommonJS. */
const { withDangerousMod, withInfoPlist, withXcodeProject, IOSConfig } = require("@expo/config-plugins");
const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");

// Preserve original transparent marks; the full plate is the edition color.
const icons = {"Blackout": { background: "#15151B", dark: false }, "Orange": { background: "#792C0D", dark: false }, "Whiteout": { background: "#F4F4F4", dark: true }, "Gold": { background: "#DEC16B", dark: true }, "Chrome": { background: "#BAC4D1", dark: true }, "ElectricBlue": { background: "#1748B8", dark: false }, "Stealth": { background: "#080808", dark: false }, "Court": { background: "#754320", dark: false }, "RoyalPurple": { background: "#542B89", dark: false }, "Championship": { background: "#831D29", dark: false }, "Emerald": { background: "#08634B", dark: false }, "RoseGold": { background: "#E0B0A8", dark: true }, "Ice": { background: "#C3E5F6", dark: true }, "USA": { background: "#192D59", dark: false }};
module.exports = function withAlternateIcons(config) {
  config = withInfoPlist(config, config => {
    const alternates = Object.fromEntries(Object.keys(icons).map(name => [name, { CFBundleIconName: name, CFBundleIconFiles: [name], UIPrerenderedIcon: false }]));
    for (const key of ["CFBundleIcons", "CFBundleIcons~ipad"]) config.modResults[key] = { ...config.modResults[key], CFBundleAlternateIcons: alternates };
    return config;
  });
  config = withXcodeProject(config, config => {
    const configurations = config.modResults.pbxXCBuildConfigurationSection();
    for (const item of Object.values(configurations)) {
      if (item && typeof item === "object" && item.buildSettings?.PRODUCT_NAME) {
        item.buildSettings.ASSETCATALOG_COMPILER_ALTERNATE_APPICON_NAMES = JSON.stringify(Object.keys(icons).join(" "));
        item.buildSettings.ASSETCATALOG_COMPILER_INCLUDE_ALL_APPICON_ASSETS = "YES";
      }
    }
    return config;
  });
  return withDangerousMod(config, ["ios", async config => {
    const sourceRoot = IOSConfig.Paths.getSourceRoot(config.modRequest.projectRoot);
    const assets = path.join(config.modRequest.projectRoot, "assets");
    const classic = path.join(config.modRequest.projectRoot, "assets", "app-icon.png");
    if (!(await sharp(classic).metadata()).width) throw new Error("Missing Classic app icon");
    for (const [name, { background, dark }] of Object.entries(icons)) {
      const source = path.join(assets, dark ? "hoopcheck-mark-light.png" : "hoopcheck-mark.png");
      if (!(await sharp(source).metadata()).hasAlpha) throw new Error("HoopCheck icon mark must have transparency");
      const mark = await sharp(source).resize(832, 832).png().toBuffer();
      const directory = path.join(sourceRoot, "Images.xcassets", `${name}.appiconset`);
      await fs.mkdir(directory, { recursive: true });
      const composed = await sharp({ create: { width: 1024, height: 1024, channels: 3, background } }).composite([{ input: mark, top: 96, left: 96 }]).png().toBuffer();
      await sharp(composed).flatten({ background }).removeAlpha().png().toFile(path.join(directory, "Icon.png"));
      await fs.writeFile(path.join(directory, "Contents.json"), JSON.stringify({ images: [{ filename: "Icon.png", idiom: "universal", platform: "ios", size: "1024x1024" }], info: { author: "expo", version: 1 } }));
    }
    return config;
  }]);
};
