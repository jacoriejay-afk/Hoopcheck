import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
const read = (p) => readFileSync(new URL(".." + p, import.meta.url), "utf8");
const load = async (p) => import("data:text/javascript;base64," + Buffer.from(ts.transpileModule(read(p), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText).toString("base64"));
const mode = await load("/lib/travel-mode.ts");
const page = read("/app/travel-mode/page.tsx");
const mobile = read("/apps/mobile/src/native/travelMode.ts");

test("country code is two letters, case-insensitive on input", () => {
  assert.equal(mode.normalizeCountryCode(" us "), "US");
  assert.equal(mode.isCountryCode("US"), true);
  assert.equal(mode.isCountryCode("us"), true);
  assert.equal(mode.isCountryCode("USA"), false);
  assert.equal(mode.isCountryCode("U"), false);
  assert.equal(mode.isCountryCode(""), false);
  assert.equal(mode.isCountryCode("U1"), false);
});

test("preference parser keeps manual rows and rejects the rest", () => {
  const row = mode.parseTravelPreference({ enabled: true, country_code: "AZ", selection_mode: "manual" });
  assert.equal(row?.enabled, true);
  assert.equal(row?.countryCode, "AZ");
  assert.equal(row?.selectionMode, "manual");
  assert.equal(mode.parseTravelPreference({ enabled: true, country_code: null, selection_mode: "manual" }), null);
  assert.equal(mode.parseTravelPreference({ enabled: true, country_code: "az", selection_mode: "manual" }), null);
  assert.equal(mode.parseTravelPreference({ enabled: false, country_code: "AZ", selection_mode: "manual" }), null);
  assert.equal(mode.parseTravelPreference({ enabled: false, country_code: null, selection_mode: "manual" })?.countryCode, null);
  assert.equal(mode.parseTravelPreference([]), null);
  assert.throws(()=>mode.travelPreferenceRow("owner-1",true,"USA","2026-12-06T00:00:00Z"),/Invalid travel preference/);
  assert.equal(mode.parseTravelPreference({ enabled: true, country_code: "US", selection_mode: "auto" }), null);
  assert.equal(mode.parseTravelPreference({ enabled: "yes", country_code: "US", selection_mode: "manual" }), null);
  assert.equal(mode.parseTravelPreference({ enabled: true, country_code: "USA", selection_mode: "manual" }), null);
  assert.equal(mode.parseTravelPreference(null), null);
});

test("save row mirrors mobile: disabling clears the country", () => {
  const on = mode.travelPreferenceRow("owner-1", true, "pt", "2026-12-06T00:00:00.000Z");
  assert.equal(on.user_id, "owner-1");
  assert.equal(on.enabled, true);
  assert.equal(on.country_code, "PT");
  assert.equal(on.selection_mode, "manual");
  const off = mode.travelPreferenceRow("owner-1", false, "PT", "2026-12-06T00:00:00.000Z");
  assert.equal(off.enabled, false);
  assert.equal(off.country_code, null);
});

test("web page mirrors mobile fields, validation and save", () => {
  assert.ok(page.includes(`from("native2_travel_preferences")`));
  assert.ok(page.includes(".upsert("));
  assert.ok(page.includes(`onConflict: "user_id"`));
  assert.ok(page.includes("Enable manual Travel Mode"));
  assert.ok(page.includes("maxLength={2}"));
  assert.ok(page.includes("Saving while disabled clears your saved country."));
  assert.ok(page.includes("Save travel preference"));
  assert.ok(page.includes("Reload preferences"));
  assert.equal(page.includes("SUPABASE_SERVICE_ROLE_KEY"), false);
});

test("mobile and web read and write the same table the same way", () => {
  assert.ok(mobile.includes(`from("native2_travel_preferences")`));
  assert.ok(mobile.includes("onConflict"));
  assert.ok(mobile.includes("user_id"));
  assert.ok(page.includes("travelPreferenceRow"));
  assert.ok(page.includes("parseTravelPreference"));
});

test("web travel fences private state and confirms exact owner and saved preference",()=>{assert.match(page,/VerifiedAccountBoundary/);assert.match(page,/await assertCurrentScope\(scope\)/);assert.match(page,/savedRow\.data\?\.user_id !== scope\.owner/);assert.match(page,/parsed\.countryCode !== expected\.country_code/);assert.match(page,/<Link href="\/leagues">/);});

test("web country discovery is bound to a confirmed saved preference and bounded timeout",()=>{
 assert.match(page,/saved\?\.enabled && saved\.countryCode && !busy && enabled/);
 assert.match(page,/country\.trim\(\)\.toUpperCase\(\)===saved\.countryCode/);
 assert.match(page,/controller\.abort\(\); pendingRef\.current = null; setBusy\(false\); setSaved\(null\)/);
 const directory=read("/components/TravelDirectory.tsx");
 assert.match(directory,/aria-pressed=\{kind===value\}/);
 assert.match(directory,/pending\.current===c&&!c\.signal\.aborted/);
 assert.doesNotMatch(directory,/geolocation|\.insert\(|\.upsert\(|\.update\(/);
});
test("web travel directory uses exact catalog labels and independently scoped pages",async()=>{
 const flags=await load("/lib/countryFlag.ts");
 const flagCode=ts.transpileModule(read("/lib/countryFlag.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
 const flagUrl="data:text/javascript;base64,"+Buffer.from(flagCode).toString("base64");
 const source=read("/lib/travel-directory.ts").replace('from "./countryFlag"', 'from "'+flagUrl+'"');
 const directory=await import("data:text/javascript;base64,"+Buffer.from(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText).toString("base64"));
 assert.equal(typeof flags.countryFlag,"function");
 assert.deepEqual(directory.travelLabels("AZ",["Azerbaijan","AZ","Austria"]),["AZ","Azerbaijan"]);
 assert.equal(directory.travelTarget("womens-leagues").path,"/womens/leagues/");
 assert.equal(directory.travelTarget("mens-leagues").mens,true);
 const row={id:"11111111-1111-4111-8111-111111111111",name:"Alpha",country:"AZ"};
 assert.deepEqual(directory.parseTravelPage([row],"AZ"),{rows:[row],hasMore:false});
 assert.throws(()=>directory.parseTravelPage([{...row,country:"PT"}],"AZ"));
 assert.throws(()=>directory.parseTravelPage([row,row],"AZ"));
});
