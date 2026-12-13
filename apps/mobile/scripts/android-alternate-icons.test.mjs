import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import aliases from "../plugins/hoopcheckIconAliases.cjs";
const read = p => readFileSync(new URL(p, import.meta.url), "utf8");
const ui = read("../components/AlternateIcons.tsx");
const names = [...ui.matchAll(/name: "([A-Za-z]+)", label:/g)].map(m => m[1]);
const launcher = {action: [{$: {"android:name": "android.intent.action.MAIN"}}], category: [{$: {"android:name": "android.intent.category.LAUNCHER"}}]};
const link = {action: [{$: {"android:name": "android.intent.action.VIEW"}}], category: [{$: {"android:name": "android.intent.category.BROWSABLE"}}], data: [{$: {"android:scheme": "hoopcheck"}}]};
test("Android aliases preserve deep links and have exactly one default launcher", () => {
  const main = {$: {"android:name": ".MainActivity", "android:exported": "true"}, "intent-filter": [launcher, link]};
  const app = {$: {"android:icon": "@mipmap/ic_launcher"}};
  aliases.registerAliases(app, main, names);
  assert.deepEqual(main["intent-filter"], [link]);
  assert.equal(main.$["android:exported"], "true");
  assert.equal(app["activity-alias"].length, 15);
  assert.deepEqual(app["activity-alias"].filter(a => a.$["android:enabled"] === "true").map(a => a.$["android:name"]), [".HoopcheckIconClassic"]);
  assert.ok(app["activity-alias"].every(a => a.$["android:targetActivity"] === ".MainActivity" && a.$["android:exported"] === "true"));
  const snapshot = JSON.stringify(app);
  aliases.registerAliases(app, main, names);
  assert.equal(JSON.stringify(app), snapshot);
});
test("unknown mixed launcher filter fails rather than dropping links", () => {
  const main = {$: {"android:name": ".MainActivity"}, "intent-filter": [{...launcher, data: link.data}]};
  assert.throws(() => aliases.registerAliases({$: {}}, main, names), /mixed launcher/);
});
test("Android native names, prebuild resources and JS selector agree", () => {
  const native = read("../modules/hoopcheck-icons/android/src/main/java/expo/modules/hoopcheckicons/HoopcheckIconsModule.kt");
  const config = JSON.parse(read("../modules/hoopcheck-icons/expo-module.config.json"));
  const plugin = read("../plugins/withAlternateIcons.cjs");
  assert.equal(names.length, 15);
  assert.ok(names.every(name => native.includes('"'+name+'"')));
  assert.ok(config.android.modules.includes("expo.modules.hoopcheckicons.HoopcheckIconsModule"));
  assert.ok(config.apple.modules.includes("HoopcheckPublicLinksModule"));
  assert.ok(ui.includes('Platform.OS === "android"'));
  assert.ok(native.includes("setComponentEnabledSettings") && native.includes("DONT_KILL_APP") && native.includes("apply(context, available, previous)"));
  assert.ok(plugin.includes("mipmap-anydpi-v26") && plugin.includes("drawable-nodpi") && plugin.includes("registerAliases"));
  assert.equal(new Set(names.map(aliases.resource)).size, names.length);
});
