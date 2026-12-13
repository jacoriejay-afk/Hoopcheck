/* eslint-disable @typescript-eslint/no-require-imports */
const prefix = ".HoopcheckIcon";
const resource = name => "hoopcheck_icon_" + name.toLowerCase();
function registerAliases(application, main, names) {
  const launcher = filter => (filter.action || []).some(a => a.$["android:name"] === "android.intent.action.MAIN") && (filter.category || []).some(c => c.$["android:name"] === "android.intent.category.LAUNCHER");
  const existing = application["activity-alias"] || [];
  const filters = main["intent-filter"] || [];
  const launchFilters = filters.filter(launcher);
  if (launchFilters.some(filter => (filter.action || []).length !== 1 || (filter.category || []).length !== 1 || (filter.data || []).length)) throw new Error("Unexpected mixed launcher intent filter");
  if (!launchFilters.length && !existing.some(alias => alias.$["android:name"] === prefix + "Classic")) throw new Error("Cannot find HoopCheck launcher");
  main["intent-filter"] = filters.filter(filter => !launcher(filter));
  const preserved = existing.filter(alias => !alias.$["android:name"].startsWith(prefix));
  application["activity-alias"] = [...preserved, ...names.map(name => ({
    $: {"android:name": prefix + name, "android:targetActivity": main.$["android:name"], "android:exported": "true", "android:enabled": name === "Classic" ? "true" : "false", "android:label": "@string/app_name", "android:icon": name === "Classic" ? (application.$["android:icon"] || "@mipmap/ic_launcher") : "@mipmap/" + resource(name)},
    "intent-filter": [{action: [{$: {"android:name": "android.intent.action.MAIN"}}], category: [{$: {"android:name": "android.intent.category.LAUNCHER"}}]}]
  }))];
  return application;
}
module.exports = { registerAliases, resource };
