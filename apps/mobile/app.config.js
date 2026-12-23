// ISOLATED QA CHECKOUT ONLY. Never publish this config to production main.
const { createHash } = require("node:crypto");
const expectedProfile = "apple-sandbox-qa-ios";
const actualKeyDigest = "6bddc368ee10eab0e1effc80aeafd4762b1385a9684276a68ef3d90c5da9de2b";
const actualOwnersDigest = "f2b2c9764aa09824fd3a56a5b92d76a7fff50a7865cc0eefe860875b9a0d7406";
const db = "https://oibsppyngtbfaitlxlvl.supabase.co", api = "https://hoopcheck-apple-sandbox-qa-03c7380a.vercel.app";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const email = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
module.exports = ({ config }) => {
  const e = process.env;
  // Local EAS config inspection has no worker metadata. Hosted workers MUST
  // also identify the exact profile/platform; normal builds from this checkout fail.
  if (e.HOOPCHECK_APPLE_SANDBOX_EAS !== "true" ||
      e.HOOPCHECK_APPLE_SANDBOX_QA_PROFILE !== expectedProfile || e.HOOPCHECK_APPLE_QA_TESTFLIGHT_INTERNAL_ONLY !== "true" ||
      e.HOOPCHECK_APPLE_SANDBOX_DEVICE || e.VERCEL_ENV || e.VERCEL_TARGET_ENV ||
      (e.EAS_BUILD_PROFILE && e.EAS_BUILD_PROFILE !== expectedProfile) ||
      (e.EAS_BUILD && (e.EAS_BUILD !== "true" || e.EAS_BUILD_PROFILE !== expectedProfile || e.EAS_BUILD_PLATFORM !== "ios")) ||
      e.SENTRY_DISABLE_AUTO_UPLOAD !== "true" || e.EXPO_NO_CAPABILITY_SYNC !== "1") throw Error("QA-only build profile required");
  const unsigned = e.HOOPCHECK_QA_UNSIGNED_COMPILE === "true";
  if (unsigned && (e.GITHUB_ACTIONS !== "true" || e.GITHUB_REF !== "refs/heads/qa/apple-sandbox-isolated-20261223" || e.GITHUB_WORKFLOW !== "Unsigned iOS Native Verification" || e.EAS_BUILD || e.EAS_BUILD_PROFILE || e.EAS_BUILD_PLATFORM)) throw Error("Unsigned compile profile is confined");
  const key = e.EXPO_PUBLIC_QA_TEST_PUBLISHABLE_KEY ?? "";
  const digest = e.HOOPCHECK_APPROVED_APPLE_SANDBOX_PUBLISHABLE_SHA256 ?? "";
  if (e.EXPO_PUBLIC_QA_TEST_SUPABASE_URL !== db || e.EXPO_PUBLIC_QA_TEST_API_URL !== api ||
      e.HOOPCHECK_APPROVED_APPLE_SANDBOX_API_ORIGIN !== api ||
      !/^sb_publishable_[A-Za-z0-9_-]{20,}$/.test(key) ||
      !/^[a-f0-9]{64}$/.test(digest) || (!unsigned && digest !== actualKeyDigest) ||
      createHash("sha256").update(key).digest("hex") !== digest) throw Error("QA backend pins required");
  const ids=[e.EXPO_PUBLIC_QA_OWNER_A,e.EXPO_PUBLIC_QA_OWNER_B];
  const emails=[e.EXPO_PUBLIC_QA_EMAIL_A,e.EXPO_PUBLIC_QA_EMAIL_B];
  if(ids.some(x=>!uuid.test(x??""))||emails.some(x=>!email.test(x??""))||
     new Set(ids).size!==2||new Set(emails.map(x=>x.toLowerCase())).size!==2)
    throw Error("Two distinct approved QA owners required");
  const owners=JSON.stringify(ids.map((id,i)=>({id,email:emails[i].toLowerCase()})));
  if((!unsigned && e.HOOPCHECK_APPROVED_QA_OWNERS_SHA256 !== actualOwnersDigest) || createHash("sha256").update(owners).digest("hex")!==e.HOOPCHECK_APPROVED_QA_OWNERS_SHA256)
    throw Error("QA owner pins required");
  if(Object.keys(e).some(k=>/^EXPO_PUBLIC_(HOOPCHECK_|APPLE_)/.test(k) &&
      k!=="EXPO_PUBLIC_HOOPCHECK_API_URL" && e[k] && e[k]!=="false"))
    throw Error("Unrelated public feature flag prohibited");
  if(config.ios?.bundleIdentifier!=="online.hoopcheck.app") throw Error("Registered Apple bundle required");
  return {...config,name:"HoopCheck Apple Sandbox QA",scheme:undefined,
    ios:{...config.ios,associatedDomains:[],usesAppleSignIn:false,entitlements:{},buildNumber:"31.2",
      infoPlist:{HoopcheckAppleSandboxDeviceQA:true,ITSAppUsesNonExemptEncryption:false}},
    updates:{enabled:false},plugins:["./qa/without-url-schemes.js"],experiments:{},
    extra:{eas:config.extra?.eas}};
};