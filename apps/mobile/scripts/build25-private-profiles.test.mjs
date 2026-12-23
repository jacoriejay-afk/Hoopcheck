import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
const cfg=readFileSync(new URL("../app.config.js",import.meta.url),"utf8");
const profiles=JSON.parse(readFileSync(new URL("../eas.json",import.meta.url),"utf8")).build;
const db="https://aaaaaaaaaaaaaaaaaaaa.supabase.co", api="https://hoopcheck-preview.example";
const preview={HOOPCHECK_PRIVATE_BUILD:"true",EXPO_PUBLIC_SUPABASE_URL:db+"/",EXPO_PUBLIC_HOOPCHECK_API_URL:api,
 HOOPCHECK_APPROVED_PREVIEW_SUPABASE_ORIGIN:db,HOOPCHECK_APPROVED_PREVIEW_API_ORIGIN:api};
function load(env){
 const sandbox={process:{env},module:{exports:{}},URL};
 runInNewContext(cfg,sandbox);
 return sandbox.module.exports({config:{plugins:[]}});
}
test("private iOS and Android profiles use preview, never auto-submission or production OTA",()=>{
 const ios=profiles["build25-private-ios"],android=profiles["build25-private-android"];
 assert.equal(ios.distribution,"store");assert.equal(android.distribution,"internal");assert.equal(android.android.buildType,"apk");
 for(const entry of [ios,android]){
  assert.equal(entry.environment,"preview");assert.equal(entry.channel,"build25-private");assert.equal(entry.env.HOOPCHECK_PRIVATE_BUILD,"true");
  assert.equal(entry.env.EXPO_PUBLIC_HOOPCHECK_NATIVE_CAMERA_ENABLED,"true");
  assert.equal(entry.env.EXPO_PUBLIC_HOOPCHECK_FEED_PUBLICATION_RECEIPTS_ENABLED,"false");
  assert.equal(entry.env.EXPO_PUBLIC_HOOPCHECK_REEL_SUBMISSIONS_ENABLED,"false");
  assert.equal(entry.env.EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED,"false");
  assert.equal(entry.env.EXPO_PUBLIC_ACCOUNT_EXPORT_FULFILLMENT_ENABLED,"false");
 }
});
test("push flags are confined to the private iOS profile and final production profile", () => {
 const ios = profiles["build25-private-ios"];
 for (const flag of [
   "EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_NATIVE_ENABLED",
   "EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_PREFERENCES_ENABLED",
   "EXPO_PUBLIC_HOOPCHECK_CHAT_PUSH_PROVIDER_ACCEPTED"
 ]) {
  assert.equal(ios.env[flag], "true");
  assert.equal(profiles.production.env?.[flag], "true");
  assert.equal(profiles.preview.env?.[flag], undefined);
  assert.equal(profiles.development.env?.[flag], undefined);
  assert.equal(profiles["build25-private-android"].env?.[flag], undefined);
 }
 assert.throws(() => load({ ...ios.env, EAS_BUILD_PROFILE: "build25-private-ios" }), /approved isolated/);
 assert.ok(load({ ...preview, ...ios.env, EAS_BUILD_PROFILE: "build25-private-ios" }).plugins.length);
});
test("private build metadata is inert without a matching isolated backend",()=>{
 assert.ok(load(preview).plugins.length);
 assert.ok(load({EAS_BUILD_PROFILE:"production"}).plugins.length);
 for(const env of [
  {EAS_BUILD_PROFILE:"build25-private-ios"}, {EAS_BUILD_PROFILE:"build25-private-android",...preview,EXPO_PUBLIC_HOOPCHECK_API_URL:undefined},
  {...preview,EXPO_PUBLIC_SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co",HOOPCHECK_APPROVED_PREVIEW_SUPABASE_ORIGIN:"https://ucbdceaieyenljcwlhnj.supabase.co"},
  {...preview,EXPO_PUBLIC_HOOPCHECK_API_URL:"https://hoopcheck.online",HOOPCHECK_APPROVED_PREVIEW_API_ORIGIN:"https://hoopcheck.online"},
  {...preview,EXPO_PUBLIC_HOOPCHECK_API_URL:"https://www.hoopcheck.online",HOOPCHECK_APPROVED_PREVIEW_API_ORIGIN:"https://www.hoopcheck.online"},
  {...preview,EXPO_PUBLIC_HOOPCHECK_API_URL:api+"/not-an-origin"},
  {...preview,HOOPCHECK_APPROVED_PREVIEW_SUPABASE_ORIGIN:"https://bbbbbbbbbbbbbbbbbbbb.supabase.co"},
 ])assert.throws(()=>load(env),/approved isolated/);
});

test("final production client configuration retains the reviewed native entitlement and scoped feature gates", () => {
 const ios=JSON.parse(readFileSync(new URL("../app.json", import.meta.url),"utf8")).expo.ios;
 assert.equal(ios.entitlements["aps-environment"],"production");
 for(const flag of ["EXPO_PUBLIC_HOOPCHECK_DM_MEDIA_ENABLED","EXPO_PUBLIC_HOOPCHECK_DM_MEDIA_VIDEO_ENABLED","EXPO_PUBLIC_HOOPCHECK_STORY_PRIVATE_REPLIES_ENABLED","EXPO_PUBLIC_HOOPCHECK_STORY_PRIVATE_REACTIONS_ENABLED","EXPO_PUBLIC_HOOPCHECK_VIDEO_STORY_STAGING_ENABLED","EXPO_PUBLIC_HOOPCHECK_VIDEO_STORY_REVIEW_LIFECYCLE_ENABLED","EXPO_PUBLIC_HOOPCHECK_REVIEWED_VIDEO_STORIES_ENABLED","EXPO_PUBLIC_ACCOUNT_DELETION_ENABLED"]) {
  assert.equal(profiles.production.env[flag],"true");
  assert.notEqual(profiles.development.env?.[flag],"true");
  assert.notEqual(profiles.preview.env?.[flag],"true");
  assert.notEqual(profiles["build25-private-ios"].env?.[flag],"true");
  assert.notEqual(profiles["build25-private-android"].env?.[flag],"true");
 }
});
