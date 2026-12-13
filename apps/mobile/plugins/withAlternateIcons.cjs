/* eslint-disable @typescript-eslint/no-require-imports -- Expo config plugins run in CommonJS. */
const { withDangerousMod, withInfoPlist, withXcodeProject, withAndroidManifest, AndroidConfig, IOSConfig } = require("@expo/config-plugins");
const fs = require("node:fs/promises");
const path = require("node:path");
const sharp = require("sharp");
const { registerAliases, resource } = require("./hoopcheckIconAliases.cjs");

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
  config = withAndroidManifest(config, config => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(config.modResults);
    const main = AndroidConfig.Manifest.getMainActivityOrThrow(config.modResults);
    registerAliases(application, main, ["Classic", ...Object.keys(icons)]);
    return config;
  });
  config = withDangerousMod(config, ["android", async config => {
    const assets = path.join(config.modRequest.projectRoot, "assets");
    const res = path.join(config.modRequest.platformProjectRoot, "app", "src", "main", "res");
    const legacy = path.join(res, "mipmap-xxxhdpi"), adaptive = path.join(res, "mipmap-anydpi-v26"), foreground = path.join(res, "drawable-nodpi");
    for (const directory of [legacy, adaptive, foreground]) await fs.mkdir(directory, { recursive: true });
    for (const [name, { background, dark }] of Object.entries(icons)) {
      const source = path.join(assets, dark ? "hoopcheck-mark-light.png" : "hoopcheck-mark.png");
      if (!(await sharp(source).metadata()).hasAlpha) throw new Error("HoopCheck icon mark must have transparency");
      const mark = await sharp(source).resize(156, 156).png().toBuffer();
      const flat = await sharp({create: {width: 192, height: 192, channels: 3, background}}).composite([{input: mark, top: 18, left: 18}]).png().toBuffer();
      const id = resource(name);
      await sharp(flat).flatten({background}).removeAlpha().png().toFile(path.join(legacy, id + ".png"));
      const safeMark = await sharp(source).resize(288, 288).png().toBuffer();
      await sharp({create: {width: 432, height: 432, channels: 4, background: "#00000000"}}).composite([{input: safeMark, top: 72, left: 72}]).png().toFile(path.join(foreground, id + "_foreground.png"));
      await fs.writeFile(path.join(adaptive, id + ".xml"), '<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android"><background android:drawable="' + background + '"/><foreground android:drawable="@drawable/' + id + '_foreground"/></adaptive-icon>');
    }
    return config;
  }]);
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
