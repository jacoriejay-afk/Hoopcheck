import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import vm from "node:vm";
import { test } from "node:test";

const base = new URL("./", import.meta.url);
const load = (name, require, env = {}) => {
  const source = readFileSync(new URL(name, base), "utf8");
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const sandboxModule = { exports: {} };
  vm.runInNewContext(code, { module: sandboxModule, exports: sandboxModule.exports, require, process: { env } });
  return sandboxModule.exports;
};
const contracts = load("contracts.ts", () => { throw Error("unexpected import"); });
const policies = load("policies.ts", (name) => {
  assert.equal(name, "./contracts");
  return contracts;
});
test("all four features default to disabled", () => {
  assert.equal(Object.keys(contracts.NATIVE2_ENABLED).length, 4);
  assert.ok(Object.values(contracts.NATIVE2_ENABLED).every(value => value === false));
});
test("attendance never bypasses chat window or authorization", () => {
  assert.equal(policies.mayOpenAttendanceChat(true, true, true), true);
  assert.equal(policies.mayOpenAttendanceChat(true, false, true), false);
  assert.equal(policies.mayOpenAttendanceChat(true, true, false), false);
});
test("check-in preflight rejects bad coordinates, timing and venue mismatch", () => {
  const e = { gameId:"g", venueId:"v", gameVenueId:"v", metersFromVenue:30, accuracyMeters:10, withinGameWindow:true, permissionGranted:true };
  assert.equal(policies.checkInPreflight(e), true);
  for (const bad of [{ venueId:"other" }, { metersFromVenue:Infinity }, { accuracyMeters:101 }, { withinGameWindow:false }, { permissionGranted:false }, { metersFromVenue:-1 }]) {
    assert.equal(policies.checkInPreflight({ ...e, ...bad }), false);
  }
});
test("travel requires valid country code", () => {
  assert.equal(policies.normalizeCountryCode(" az "), "AZ");
  assert.equal(policies.normalizeCountryCode("Azerbaijan"), null);
});
test("highlight publishing requires branding, entitlement and moderation", () => {
  const clip = { status:"ready", watermarkApplied:true, endCardApplied:true };
  assert.equal(policies.mayPublishHighlight(clip, true, true), true);
  assert.equal(policies.mayPublishHighlight({ ...clip, endCardApplied:false }, true, true), false);
  assert.equal(policies.mayPublishHighlight(clip, false, true), false);
  assert.equal(policies.mayPublishHighlight(clip, true, false), false);
});

test("manual travel requires exact explicit opt-in and leaves other holds unchanged", () => {
  for (const value of [undefined, "", "false", "TRUE", "1", " true "]) {
    const loaded = load("contracts.ts", () => { throw Error("unexpected import"); }, { EXPO_PUBLIC_HOOPCHECK_MANUAL_TRAVEL_ENABLED: value });
    assert.ok(Object.values(loaded.NATIVE2_ENABLED).every(v => v === false));
  }
  const enabled = load("contracts.ts", () => { throw Error("unexpected import"); }, { EXPO_PUBLIC_HOOPCHECK_MANUAL_TRAVEL_ENABLED: "true" });
  assert.equal(enabled.NATIVE2_ENABLED.travelMode, true);
  for (const key of ["arenaCheckIn", "highlightCamera", "verificationVideo"]) assert.equal(enabled.NATIVE2_ENABLED[key], false);
});

test("highlight capture requires both existing local camera and branded export opt-ins",()=>{
 for(const camera of [undefined,"false","true"]){for(const branded of [undefined,"false","true"]){
  const loaded=load("contracts.ts",()=>{throw Error("unexpected import");},{EXPO_PUBLIC_HOOPCHECK_NATIVE_CAMERA_ENABLED:camera,EXPO_PUBLIC_HOOPCHECK_HIGHLIGHT_EXPORT_ENABLED:branded});
  assert.equal(loaded.NATIVE2_ENABLED.highlightCamera,camera==="true"&&branded==="true");
  assert.equal(loaded.NATIVE2_ENABLED.verificationVideo,false);
  assert.equal(loaded.NATIVE2_ENABLED.arenaCheckIn,false);
 }}
});

test("Arena and verification video opt-ins are independent and require the proper camera gate",()=>{
 for(const arena of [undefined,"false","true"]){for(const camera of [undefined,"false","true"]){for(const video of [undefined,"false","true"]){
  const loaded=load("contracts.ts",()=>{throw Error("unexpected import");},{EXPO_PUBLIC_HOOPCHECK_ARENA_SUBMISSION_ENABLED:arena,EXPO_PUBLIC_HOOPCHECK_NATIVE_CAMERA_ENABLED:camera,EXPO_PUBLIC_HOOPCHECK_VERIFICATION_VIDEO_SUBMISSION_ENABLED:video});
  assert.equal(loaded.NATIVE2_ENABLED.arenaCheckIn,arena==="true");
  assert.equal(loaded.NATIVE2_ENABLED.verificationVideo,camera==="true"&&video==="true");
  assert.equal(loaded.NATIVE2_ENABLED.highlightCamera,false);
  assert.equal(loaded.NATIVE2_ENABLED.travelMode,false);
 }}}
});
