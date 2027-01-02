import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { materialize as materializeProtected } from "../apple-review-api-only/materialize.mjs";
import { gatewayRoutePaths, gatewayContractSha256 } from "../app-review-public-gateway/contract.mjs";
import { approvedWorker } from "./approved-worker.mjs";

const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const blob = bytes => createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
const replace = (text, before, after) => {
  const parts = text.split(before);
  if (parts.length !== 2) throw Error("Cloudflare source shape changed.");
  return parts[0] + after + parts[1];
};
const template = name => readFileSync(new URL(name, import.meta.url), "utf8");
export function validWorkerIdentity(value) {
  return value !== null && typeof value === "object" &&
    Object.keys(value).sort().join() === "accountId,subdomain" &&
    typeof value.accountId === "string" && /^[a-f0-9]{32}$/.test(value.accountId) &&
    typeof value.subdomain === "string" && /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(value.subdomain);
}
export function cloudflareContext(source) {
  source = replace(source, '"vercel-generated-deployment-v1"', '"cloudflare-version-url-v1"');
  const start = source.indexOf("export function requireImmutableReviewOrigin(");
  const end = source.indexOf("export function createAppleReviewContext(", start);
  if (start < 0 || end <= start) throw Error("Cloudflare context shape changed.");
  return source.slice(0, start) + `export function requireImmutableReviewOrigin(value: unknown): string {
  if (typeof value !== "string" ||
      !/^https:\\/\\/[a-f0-9]{8}-hoopcheck-review-gateway\\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.workers\\.dev$/.test(value))
    return unavailable();
  return value;
}
` + source.slice(end);
}
export function cloudflareAdmission(source) {
  source = 'import { currentCloudflareReviewOrigin } from "./cloudflare-review-runtime";\n' + source;
  const start = source.indexOf("export function immutableReviewRuntimeOrigin(");
  const end = source.indexOf("// Home/Feed is an explicitly", start);
  if (start < 0 || end <= start) throw Error("Cloudflare admission shape changed.");
  source = source.slice(0, start) + `export function immutableReviewRuntimeOrigin(env: Record<string,string|undefined>) {
  if (env.HOOPCHECK_APP_REVIEW_API_ORIGIN_MODE !== REVIEW_IMMUTABLE_ORIGIN_MODE ||
      env.HOOPCHECK_APP_REVIEW_API_ORIGIN !== undefined ||
      env.HOOPCHECK_APP_REVIEW_APPROVED_API_ORIGIN !== undefined ||
      ["VERCEL_ENV","VERCEL_TARGET_ENV","VERCEL_PROJECT_ID","VERCEL_URL","VERCEL_DEPLOYMENT_ID"].some(k => env[k] !== undefined))
    return deny();
  return requireImmutableReviewOrigin(currentCloudflareReviewOrigin());
}

` + source.slice(end);
  return replace(source, '     env.VERCEL_ENV!=="preview" || env.VERCEL_TARGET_ENV!=="preview" ||\n', "");
}
function walk(root, dir = "") {
  return readdirSync(resolve(root, dir), { withFileTypes: true }).flatMap(entry => {
    const path = dir ? dir + "/" + entry.name : entry.name;
    if (entry.isDirectory()) return walk(root, path);
    if (!entry.isFile()) throw Error("Unexpected generated file.");
    return [path];
  });
}
export function materializeCloudflare(sourceDir, outputDir, revision) {
  const source = resolve(sourceDir), output = resolve(outputDir);
  const outside = (a,b) => { const r = relative(a,b); return r === ".." || r.startsWith(".."+sep) || isAbsolute(r); };
  if (realpathSync(source) !== source || realpathSync(dirname(output)) !== dirname(output) ||
      !outside(source,output) || !outside(output,source) || existsSync(output) || !/^[a-f0-9]{40}$/.test(revision))
    throw Error("A clean source revision and new external output are required.");
  const git = (...args) => execFileSync("git", ["-C",source,...args], {encoding:"utf8"}).trim();
  if (git("rev-parse","HEAD") !== revision || git("status","--porcelain","--untracked-files=no"))
    throw Error("Exact clean source revision required.");
  for (const name of ["materialize.mjs","approved-worker.mjs","runtime.template.ts","worker.template.ts","wrangler.template.json"]) {
    const path = "ops/app-review-cloudflare/" + name;
    if (git("rev-parse",revision+":"+path) !== blob(readFileSync(new URL("./"+name,import.meta.url))) ||
        git("rev-parse",revision+":"+path) !== blob(readFileSync(resolve(source,path))))
      throw Error("Cloudflare source pin mismatch.");
  }
  if (approvedWorker !== null && !validWorkerIdentity(approvedWorker)) throw Error("Invalid worker identity.");
  const stage = mkdtempSync(resolve(dirname(output),".cf-review-"));
  try {
    const artifact = resolve(stage,"source");
    const base = materializeProtected(source, artifact, revision);
    if ([...base.routes].sort().join("\n") !== gatewayRoutePaths.join("\n")) throw Error("Route contract mismatch.");
    const read = path => readFileSync(resolve(artifact,path),"utf8");
    const write = (path,value) => writeFileSync(resolve(artifact,path),value);
    write("lib/auth/apple-review-context.ts",cloudflareContext(read("lib/auth/apple-review-context.ts")));
    write("lib/server/apple/review-admission.ts",cloudflareAdmission(read("lib/server/apple/review-admission.ts")));
    for (const path of ["app/api/mobile/bootstrap/route.ts","lib/server/apple/http.ts"]) {
      const code = read(path);
      let portable = replace(code, 'import { NextResponse } from "next/server";', "").replaceAll("NextResponse.json","Response.json");
      if (path === "app/api/mobile/bootstrap/route.ts") {
        portable = replace(portable, 'import { mobileWorkspaceAccess } from "../../../../lib/ambassador/mobile-access";', "");
        portable = replace(portable, `const workspaceRead = review ? Promise.resolve(deniedWorkspaces) : mobileWorkspaceAccess(scoped, match[1], auth.user, profileRead, controller.signal)
      .catch(() => deniedWorkspaces);`, "const workspaceRead = Promise.resolve(deniedWorkspaces);");
      }
      write(path, portable);
    }
    const certs = {};
    for (const name of ["AppleIncRootCertificate.cer","AppleRootCA-G2.cer","AppleRootCA-G3.cer"]) {
      const path = "lib/server/apple/certs/" + name;
      const bytes = readFileSync(resolve(source,path));
      if (git("rev-parse",revision+":"+path) !== blob(bytes)) throw Error("Certificate pin mismatch.");
      certs[name] = bytes.toString("base64");
    }
    write("lib/server/apple/cloudflare-apple-roots.ts","export const appleRootDer: Record<string,string> = " + JSON.stringify(certs) + ";\n");
    const proofPath = "lib/server/apple/proofs.ts";
    let proof = read(proofPath);
    proof = 'import { appleRootDer } from "./cloudflare-apple-roots";\n' + proof;
    proof = replace(proof,'readFileSync(join(process.cwd(),"lib/server/apple/certs",name))','Buffer.from(appleRootDer[name],"base64")');
    proof = replace(proof,'import { readFileSync } from "node:fs";',"");
    proof = replace(proof,'import { join } from "node:path";',"");
    write(proofPath,proof);
    // Next's server-only marker is a bundler guard. The Worker entry is the
    // sole entry point and never imports these modules into the native app.
    for (const path of walk(artifact).filter(p => p.startsWith("lib/") && /\.tsx?$/.test(p))) {
      const code = read(path);
      if (code.includes('import "server-only";')) write(path,code.replaceAll('import "server-only";',""));
    }
    write("lib/server/apple/cloudflare-review-runtime.ts",
      replace(template("./runtime.template.ts"),"/* APPROVED_WORKER_IDENTITY */ null",JSON.stringify(approvedWorker)));
    write("cloudflare-review-worker.ts",template("./worker.template.ts"));
    write("wrangler.jsonc",template("./wrangler.template.json"));
    for (const path of ["proxy.ts","review-api-only-ordinary-proxy.ts","lib/server/apple/review-only-proxy.ts",
      "review-api-only-source-manifest.json"]) rmSync(resolve(artifact,path));
    // No Next application, assets, scripts or deploy hooks are needed by this entry.
    const pkg = JSON.parse(read("package.json"));
    pkg.scripts = {};
    write("package.json",JSON.stringify(pkg,null,2)+"\n");
    const files = Object.fromEntries(walk(artifact).sort().map(path => [path,sha(readFileSync(resolve(artifact,path)))]));
    const manifest = { kind:"isolated-cloudflare-review-source", sourceRevision:revision,
      workerIdentity:approvedWorker, gatewayContractSha256, routes:gatewayRoutePaths,
      deploymentAuthorized:false, files };
    write("review-cloudflare-source-manifest.json",JSON.stringify(manifest,null,2)+"\n");
    renameSync(artifact,output);
    return manifest;
  } finally { rmSync(stage,{recursive:true,force:true}); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 5) throw Error("Usage: node materialize.mjs SOURCE NEW_OUTPUT EXACT_COMMIT");
  const m = materializeCloudflare(...process.argv.slice(2));
  console.log(JSON.stringify({kind:m.kind, routeCount:m.routes.length, identityPinned:!!m.workerIdentity, deploymentAuthorized:false}));
}
