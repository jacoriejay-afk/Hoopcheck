import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { cloudflareContext } from "./materialize.mjs";
import { approvedPin, approvedGatewayManifest } from "./approved-native.mjs";
import { verifyCloudflareManifest } from "./native-contract.mjs";

const inputs = Object.freeze({
  'apps/mobile/src/native/useNativeAccount.ts': "6979cac219ecbd9c9f653f781aa66ac2964b5855",
  'apps/mobile/src/native/accountClient.ts': "aa7bb1f212043ed84a16240c1bd722d07ac98dd4",
  'apps/mobile/src/native/storekit.tsx': "a2f1203adab0f90eedf3a4d21297b76204adfa6a",
  'apps/mobile/src/native/storekitClient.ts': "e2cbc109925ae24b2dd22a703784f8982b4569a5",
  'apps/mobile/src/native/reviewCohortClient.ts': "b9359a57b7fb12a58d83ceb5f82027e52bbf7b3d",
  'apps/mobile/src/native/reviewHomeTextFeed.ts': "76943983a5b8015aaa87e8235eac5b85fde8e759",
  'apps/mobile/src/native/reviewDirectory.ts': "e17d51b69d64d1af38af0767b9694b4974489ce0",
  'lib/auth/mfa-core.ts': "90d9586eff7609d91305273571be6359298c6074",
  'lib/billing/membership.ts': "036976fbcd5da1239fa145d29d3f790822f20b81",
  "apps/mobile/package.json": "94f7a0562791c60382189a01c5e6b7dbf72754c1",
  "apps/mobile/src/lib/runtimeEnvironment.ts": "fee39ee1a50e39cf0548cc6fcbacf2b764220898",
  "apps/mobile/src/lib/runtimeEnvironmentCore.ts": "c92dcfa44239676b327434b5580d42674f6aa705",
  "apps/mobile/src/lib/reviewSupabaseFetch.ts": "f7a2138734ef45fa9ae1f3637f57ecdb9f71b623",
  "lib/auth/apple-review-context.ts": "1c3c7b541222aa7259db1c8fe25e1701682649e9",
  "apps/mobile/app/dashboard.tsx": "970e70241b99170492887a00e5565f88c94854cf",
  "apps/mobile/app/sign-in.tsx": "56635ad7d44c4478d24b5af5c62b9944dcf00c98",
});
const database = "https://oibsppyngtbfaitlxlvl.supabase.co";
const publicKey = "sb_publishable_ePBBG6CRJAQmC0CQkYqUCQ_4KpbXSDz";
const hash = (algorithm, value) => createHash(algorithm).update(value).digest("hex");
const blob = value => {
  const bytes = Buffer.from(value);
  return createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
};
const templatePins = Object.freeze({"entry.template.txt": "fa90509fd525a888e10180450b7694173bc70ab0", "policy.cjs": "a02f1aa46427b0d3d4c24398d93a6d0637afbb12", "exit.template.txt": "53eff16eb4627dcb2108fe1a471374d6bb7f0e8b"});
const template = name => {
  const file = name.replace("./","");
  const source = readFileSync(new URL("../app-review-native-gateway/" + file, import.meta.url), "utf8");
  if (blob(source) !== templatePins[file]) throw Error("Native review template pin mismatch.");
  return source;
};
const replaceOnce = (value, from, to) => {
  const pieces = value.split(from);
  if (pieces.length !== 2) throw Error("Native review source shape changed.");
  return pieces[0] + to + pieces[1];
};
function verifyPin(pin) {
  const keys = ["version","projectId","origin","deploymentId","sourceRevision",
    "sourceManifestSha256","securityReviewSha256","hostingCoverageSha256","publishableKeySha256"];
  if (!pin || typeof pin !== "object" || Object.keys(pin).sort().join() !== keys.sort().join() ||
      pin.version !== 1 || typeof pin.projectId !== "string" || !/^[a-f0-9]{32}$/.test(pin.projectId) ||
      typeof pin.deploymentId !== "string" || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(pin.deploymentId) ||
      typeof pin.sourceRevision !== "string" || !/^[a-f0-9]{40}$/.test(pin.sourceRevision) || pin.sourceRevision === "0".repeat(40) ||
      typeof pin.origin !== "string" ||
      !/^https:\/\/[a-f0-9]{8}-hoopcheck-review-gateway\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.workers\.dev$/.test(pin.origin) ||
      !["sourceManifestSha256","securityReviewSha256","hostingCoverageSha256","publishableKeySha256"].every(
        key => typeof pin[key] === "string" && /^[a-f0-9]{64}$/.test(pin[key]) && pin[key] !== "0".repeat(64)) ||
      pin.publishableKeySha256 !== hash("sha256", publicKey))
    throw Error("Independently reviewed gateway pin is unavailable.");

  return pin;
}

// Pure source planning only. Tests use synthetic pins. A real build must use
// the source-owned approvedPin, which remains null until independent review.
export function planCloudflareNativeOverlay(files, pin = approvedPin, manifest = approvedGatewayManifest) {
  verifyPin(pin);
  verifyCloudflareManifest(manifest, pin);
  for (const [path, expected] of Object.entries(inputs))
    if (typeof files[path] !== "string" || blob(files[path]) !== expected) throw Error("Native source pin mismatch.");
  const pkg = JSON.parse(files["apps/mobile/package.json"]);
  if (pkg.main !== "expo-router/entry") throw Error("Unexpected native entry.");
  pkg.main = "./review-bootstrap-entry.js";
  const pinDigest = hash("sha256", JSON.stringify(Object.fromEntries(
    Object.entries(pin).sort(([a],[b]) => a.localeCompare(b)))));
  const corePin = { version: 2, database, origin: pin.origin, deploymentId: pin.deploymentId,
    finalAttestationSha256: pinDigest, publishableKey: publicKey };
  const corePath = "apps/mobile/src/lib/runtimeEnvironmentCore.ts";
  let core = replaceOnce(files[corePath], "return null; // REVIEWED_NATIVE_ORIGIN_PIN_NOT_AUTHORIZED",
    "return Object.freeze(" + JSON.stringify(corePin) + ");");
  core = replaceOnce(core, '!/^dpl_[A-Za-z0-9]{12,64}$/.test(pin.deploymentId)',
    '!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(pin.deploymentId)');
  const contextPath = "lib/auth/apple-review-context.ts";
  const context = cloudflareContext(files[contextPath]);
  const runtime = `import { createNativeRuntimeLatch } from "./runtimeEnvironmentCore";
const runtime = createNativeRuntimeLatch({
  supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
  supabaseKey: process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  apiOrigin: process.env.EXPO_PUBLIC_HOOPCHECK_API_URL,
}, ${JSON.stringify({ database, api: pin.origin, approvedApi: pin.origin,
    publishableKey: publicKey, approvedPublishableKey: publicKey })});
export const selectReviewBeforeImport = runtime.selectReviewBeforeImport;
export const nativeEnvironment = runtime.read;
`;
  const signInPath = "apps/mobile/app/sign-in.tsx";
  let signIn = replaceOnce(files[signInPath], 'import { guardNativeExternalAction }',
    'import ReviewExitControl from "../review-exit-control";\nimport { guardNativeExternalAction }');
  signIn = replaceOnce(signIn, '<BrandHeading accessibilityRole="header" size="hero">{t("welcomeBack")}</BrandHeading>',
    '<ReviewExitControl />\n            <BrandHeading accessibilityRole="header" size="hero">{t("welcomeBack")}</BrandHeading>');
  // Review sessions must never revoke other sessions on the same Test account.
  const fetchPath = "apps/mobile/src/lib/reviewSupabaseFetch.ts";
  const scopedFetch = replaceOnce(files[fetchPath],
    '(!url.search||["?scope=local","?scope=global","?scope=others"].includes(url.search))',
    'url.search==="?scope=local"');
  const dashboardPath = "apps/mobile/app/dashboard.tsx";
  let dashboard = replaceOnce(files[dashboardPath], 'import { supabase } from "../src/lib/supabase";',
    'import { supabase } from "../src/lib/supabase";\nimport { nativeEnvironment } from "../src/lib/runtimeEnvironment";');
  dashboard = replaceOnce(dashboard, 'const { error } = await supabase.auth.signOut();',
    'const { error } = await supabase.auth.signOut(nativeEnvironment().review ? { scope: "local" } : undefined);');
  return Object.freeze({
    "apps/mobile/package.json": JSON.stringify(pkg, null, 2) + "\n",
    [corePath]: core,
    [contextPath]: context,
    "apps/mobile/src/lib/runtimeEnvironment.ts": runtime,
    [signInPath]: signIn,
    [fetchPath]: scopedFetch,
    [dashboardPath]: dashboard,
    "apps/mobile/review-bootstrap-entry.js": template("./entry.template.txt"),
    "apps/mobile/review-bootstrap-policy.cjs": template("./policy.cjs"),
    "apps/mobile/review-exit-control.tsx": template("./exit.template.txt"),
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // This command only reports readiness. It never creates a build or modifies a checkout.
  try { verifyPin(approvedPin); verifyCloudflareManifest(approvedGatewayManifest, approvedPin); console.log("Reviewed pin present; source planning only."); }
  catch { console.error("Cloudflare native overlay held. A reviewed Worker pin is required."); process.exitCode = 1; }
}
