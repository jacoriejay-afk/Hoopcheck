import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

// A source-only dedicated runtime. It cannot publish, deploy, read .env,
// install dependencies, run Next, change the input repository, or set keys.
export const routes = Object.freeze({
  "app/api/mobile/review/cohort/route.ts": "c885dd2ac1c1b068a5e7e7f1a2128136777b16a8",
  "app/api/mobile/bootstrap/route.ts": "8205c78cb70459dd8d202925abe4526a2606e0d1",
  "app/api/membership/route.ts": "c2dc981441471c06dcfb3e9890bbca0e06e845e3",
  "app/api/mobile/purchases/config/route.ts": "972131e49198bf232c36f8697e9a292347e05ece",
  "app/api/mobile/purchases/intent/route.ts": "ca1f729f8eb2606e60bcc0dbfb1c2ebd42f94c17",
  "app/api/mobile/purchases/sync/route.ts": "3b5d3fe88850cb14f60a3e679bd2dc6eafa81ea9",
  "app/auth/native-captcha/route.ts": "c2fe0cf7ea24c3df6cbc2c2af720dc83af02a806",
});
const pins = Object.freeze({
  ...routes,
  "proxy.ts": "c221504ab7dd8f3353652a2beeacf341b2a09953",
  "lib/server/apple/review-admission.ts": "9eb2ddee1a575dc7c764576093ce38078ccc2cfc",
  "lib/server/apple/review-cohort-proof.ts": "cc1a79794122af23da1e7adaec091ed744beedcc",
  "lib/server/apple/review-operation.ts": "ae2578e01505099ca27f19732540f5a4dbe435c9",
  "next.config.ts": "39354827c8663d71c67302aa98d23c3b766ea91d",
  "vercel.json": "34812068e1253da803dd865fb575e538a05beaef",
});
const gitBlob = bytes => createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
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
  // All exact pins are verified before any output is written.
  for (const [path, expected] of Object.entries(pins))
    if (gitBlob(read(path))!==expected) throw Error("Review source pin mismatch: "+path);
  const tracked = execFileSync("git",["-C",source,"ls-files","-z","lib","types"],{encoding:"utf8"}).split("\0").filter(Boolean);
  if (tracked.some(p=>!/^(?:lib|types)\//.test(p)||/(?:^|\/)\.env(?:\.|$)|\.(?:p8|key|pem|p12)$/i.test(p))) throw Error("Unexpected source path.");
  const sourceFiles = new Map(tracked.map(p=>[p,read(p)]));
  for (const path of Object.keys(routes)) sourceFiles.set(path,read(path));
  sourceFiles.set("lib/server/apple/review-only-proxy.ts",readFileSync(new URL("../../lib/server/apple/review-only-proxy.ts",import.meta.url)));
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
  const manifest={kind:"review-api-only-source",sourceRevision,deploymentAuthorized:false,
    routes:Object.keys(routes).sort(), files:Object.fromEntries([...sourceFiles].sort(([a],[b])=>a.localeCompare(b)).map(([p,b])=>[p,sha256(b)]))};
  writeFileSync(resolve(output,"review-api-only-source-manifest.json"),JSON.stringify(manifest,null,2)+"\n",{flag:"wx"});
  return manifest;
}
if (process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  if(process.argv.length!==5) throw Error("Usage: node materialize.mjs <checked-out-source> <new-external-output-directory> <exact-commit-sha>");
  const m=materialize(process.argv[2],process.argv[3],process.argv[4]);
  console.log(JSON.stringify({kind:m.kind,routeCount:m.routes.length,fileCount:Object.keys(m.files).length,deploymentAuthorized:false}));
}
