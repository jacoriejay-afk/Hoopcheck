import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

// A source-only dedicated runtime. It cannot publish, deploy, read .env,
// install dependencies, run Next, change the input repository, or set keys.
export const routes = Object.freeze({
  "app/api/mobile/review/cohort/route.ts": "c885dd2ac1c1b068a5e7e7f1a2128136777b16a8",
  "app/api/mobile/review/home-feed/route.ts": "ef079fad94d75b89c3769eeab8496465816ea16e",
  "app/api/mobile/bootstrap/route.ts": "67aea819acce27132bd2e138886b7622d5d31658",
  "app/api/membership/route.ts": "c2dc981441471c06dcfb3e9890bbca0e06e845e3",
  "app/api/mobile/purchases/config/route.ts": "972131e49198bf232c36f8697e9a292347e05ece",
  "app/api/mobile/purchases/intent/route.ts": "ca1f729f8eb2606e60bcc0dbfb1c2ebd42f94c17",
  "app/api/mobile/purchases/sync/route.ts": "3b5d3fe88850cb14f60a3e679bd2dc6eafa81ea9",
  "app/auth/native-captcha/route.ts": "c2fe0cf7ea24c3df6cbc2c2af720dc83af02a806",
});
const pins = Object.freeze({
  ...routes,
  "proxy.ts": "c221504ab7dd8f3353652a2beeacf341b2a09953",
  "lib/server/apple/review-admission.ts": "e5da51777d8ac9e0dbb0c7e1e2383b24840f9ddb",
  "lib/auth/apple-review-context.ts": "1c3c7b541222aa7259db1c8fe25e1701682649e9",
  "lib/auth/mfa-core.ts": "90d9586eff7609d91305273571be6359298c6074",
  "lib/server/apple/review-only-proxy.ts": "2dc5136fff73c64f9c627f58a954ff7c21441c0d",
  "lib/server/apple/membership.ts": "ffa5259006c2f5bd0d420f41e2233c0238b6c9b5",
  "lib/server/apple/service.ts": "2b81a2829b4b824628e98220dc3e6f86e6180c03",
  "lib/server/apple/review-cohort-proof.ts": "cc1a79794122af23da1e7adaec091ed744beedcc",
  "lib/server/apple/review-operation.ts": "ae2578e01505099ca27f19732540f5a4dbe435c9",
  "next.config.ts": "39354827c8663d71c67302aa98d23c3b766ea91d",
});
const gitBlob = bytes => createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
// The isolated artifact does not copy either deployment map. Bind their raw
// bytes to the exact approved clean source revision, and require the complete
// existing disabled schema. Adding another explicit false hold is not a runtime
// change and must not invalidate otherwise exact functional source pins.
const deploymentHoldPaths = ["vercel.json", "apps/mobile/vercel.json"];
const requiredHoldBranches = ["main", "review/apple-review-api-only-runtime-20261228", "review/apple-review-materializer-scalar-reconcile-20261229", "review/app-review-home-feed-api-only-20261231"];
const expectedIgnoreCommand = "test \"$(git log -1 --format=%s)\" = \"Hold Vercel: HoopCheck mobile editorial PR 1486\"";
function verifyDeploymentHold(bytes, expectedBlob) {
  if (!/^[0-9a-f]{40}$/.test(expectedBlob) || gitBlob(bytes)!==expectedBlob) throw Error("Review deployment hold blob mismatch.");
  const raw=bytes.toString("utf8");
  const config=JSON.parse(raw);
  const exactKeys=(value,keys)=>value!==null && typeof value==="object" && !Array.isArray(value) &&
    Object.keys(value).sort().join(",")===keys;
  if (JSON.stringify(config,null,2)+"\n"!==raw ||
      !exactKeys(config,"git,ignoreCommand") || config.ignoreCommand!==expectedIgnoreCommand ||
      !exactKeys(config.git,"deploymentEnabled")) throw Error("Review deployment hold shape mismatch.");
  const map=config.git.deploymentEnabled;
  if (map===null || typeof map!=="object" || Array.isArray(map) ||
      !requiredHoldBranches.every(name=>Object.hasOwn(map,name) && map[name]===false) ||
      Object.entries(map).some(([name,value])=>!(/^[A-Za-z0-9._/-]+$/.test(name)) ||
        ["__proto__","constructor","prototype"].includes(name) || value!==false)) throw Error("Review deployment hold unavailable.");
  return Object.freeze({gitBlob:expectedBlob,sha256:sha256(bytes)});
}
export const wrapperSource = `import type { NextRequest } from "next/server";
import { proxy as ordinaryProxy } from "./review-api-only-ordinary-proxy";
import { reviewOnlyProxy } from "./lib/server/apple/review-only-proxy";
export async function proxy(request: NextRequest) { return reviewOnlyProxy(request, ordinaryProxy); }
export const config = { matcher: ["/:path*"] };
`;
// Redirects run before proxy in Next. Do not inherit ordinary redirects,
// rewrites, public assets, static pages, or the image optimization surface.
export const nextConfigSource = `import type { NextConfig } from "next";
const config: NextConfig = {
  poweredByHeader: false,
  skipMiddlewareUrlNormalize: true,
  skipTrailingSlashRedirect: true,
  images: { unoptimized: true },
  async headers() {
    return [{ source: "/(.*)", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "DENY" },
      { key: "Referrer-Policy", value: "no-referrer" },
      { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
      { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
      { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains; preload" },
      { key: "Cache-Control", value: "private, no-store, max-age=0" },
      { key: "X-Robots-Tag", value: "noindex, nofollow" },
    ] }];
  },
  outputFileTracingIncludes: {
    "/api/mobile/purchases/**/*": ["./lib/server/apple/certs/*.cer"],
    "/api/membership": ["./lib/server/apple/certs/*.cer"],
  },
};
export default config;
`;

export function materialize(sourceDir, outputDir, expectedRevision) {
  const source = resolve(sourceDir), output = resolve(outputDir);
  if (output === source || !relative(source,output).startsWith(".."+sep))
    throw Error("Output must be outside the input repository.");
  if (existsSync(output)) throw Error("Output must be a new directory.");
  const read = path => {
    const location = resolve(source,path);
    if (!location.startsWith(source+sep) || !lstatSync(location).isFile()) throw Error("Nonregular input: "+path);
    return readFileSync(location);
  };
  if (typeof expectedRevision!=="string"||!/^[0-9a-f]{40}$/.test(expectedRevision)) throw Error("Exact Git revision required.");
  const git = args => execFileSync("git",["-C",source,...args],{encoding:"utf8"}).trim();
  const sourceRevision=git(["rev-parse","HEAD"]);
  if(sourceRevision!==expectedRevision || git(["status","--porcelain","--untracked-files=no"])) throw Error("Exact clean source revision required.");
  // The executing materializer and the selected checkout must be the exact
  // same reviewed implementation. No source from a second checkout is used.
  const materializerPath="ops/apple-review-api-only/materialize.mjs";
  const materializerGitBlob=git(["rev-parse",sourceRevision+":"+materializerPath]);
  if (!/^[0-9a-f]{40}$/.test(materializerGitBlob) ||
      gitBlob(read(materializerPath))!==materializerGitBlob ||
      gitBlob(readFileSync(fileURLToPath(import.meta.url)))!==materializerGitBlob) throw Error("Review materializer revision mismatch.");
  // All exact pins are verified before any output is written.
  for (const [path, expected] of Object.entries(pins))
    if (gitBlob(read(path))!==expected) throw Error("Review source pin mismatch: "+path);
  const deploymentHolds=Object.fromEntries(deploymentHoldPaths.map(path=>[path,
    verifyDeploymentHold(read(path),git(["rev-parse",sourceRevision+":"+path]))]));
  const tracked = execFileSync("git",["-C",source,"ls-files","-z","lib","types"],{encoding:"utf8"}).split("\0").filter(Boolean);
  if (tracked.some(p=>!/^(?:lib|types)\//.test(p)||/(?:^|\/)\.env(?:\.|$)|\.(?:p8|key|pem|p12)$/i.test(p))) throw Error("Unexpected source path.");
  const sourceFiles = new Map(tracked.map(p=>[p,read(p)]));
  for (const path of Object.keys(routes)) sourceFiles.set(path,read(path));
  sourceFiles.set("lib/server/apple/review-only-proxy.ts",read("lib/server/apple/review-only-proxy.ts"));
  sourceFiles.set("review-api-only-ordinary-proxy.ts",read("proxy.ts"));
  sourceFiles.set("proxy.ts",Buffer.from(wrapperSource));
  sourceFiles.set("next.config.ts",Buffer.from(nextConfigSource));
  const pkg=JSON.parse(read("package.json").toString("utf8"));
  const lock=read("package-lock.json");
  if (pkg.workspaces) throw Error("Unexpected workspace package.");
  pkg.scripts={build:"next build",start:"next start"};
  sourceFiles.set("package.json",Buffer.from(JSON.stringify(pkg,null,2)+"\n"));
  sourceFiles.set("package-lock.json",lock);
  const tsconfig=JSON.parse(read("tsconfig.json").toString("utf8"));
  tsconfig.include=["next-env.d.ts","proxy.ts","review-api-only-ordinary-proxy.ts","app/**/*.ts","types/**/*.d.ts",".next/types/**/*.ts",".next/dev/types/**/*.ts"];
  sourceFiles.set("tsconfig.json",Buffer.from(JSON.stringify(tsconfig,null,2)+"\n"));
  // No vercel.json, app layout/page, public assets, pages/ or src/app copied.
  // Future protected deployment is separately authorized; no auto-deploy config.
  mkdirSync(output,{recursive:false});
  for (const [path,bytes] of sourceFiles) {
    const location=resolve(output,path);
    mkdirSync(dirname(location),{recursive:true});writeFileSync(location,bytes,{flag:"wx"});
  }
  const manifest={kind:"review-api-only-source",originMode:"vercel-generated-deployment-v1",sourceRevision,deploymentAuthorized:false,materializerGitBlob,deploymentHolds,
    routes:Object.keys(routes).sort(), files:Object.fromEntries([...sourceFiles].sort(([a],[b])=>a.localeCompare(b)).map(([p,b])=>[p,sha256(b)]))};
  writeFileSync(resolve(output,"review-api-only-source-manifest.json"),JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
  return manifest;
}
if (process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  if(process.argv.length!==5) throw Error("Usage: node materialize.mjs <checked-out-source> <new-external-output-directory> <exact-commit-sha>");
  const m=materialize(process.argv[2],process.argv[3],process.argv[4]);
  console.log(JSON.stringify({kind:m.kind,routeCount:m.routes.length,fileCount:Object.keys(m.files).length,deploymentAuthorized:false}));
}
