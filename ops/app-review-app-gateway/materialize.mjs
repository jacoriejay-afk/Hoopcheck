import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { materialize as materializeOriginal } from "../apple-review-api-only/materialize.mjs";

// A separate, independently reviewed source change must bind the new project.
// Environment variables and request headers cannot override this pin.
export const PROJECT_ID = null;
const forbiddenProjects = new Set([
  "prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz", // existing protected project
  "prj_E9zgRLvBt6FcxgwNZ0q9USmrup7s", // production
  "prj_TalEGlZgWszUAeot43ivOICtkbAZ", // Stripe sandbox
]);
const sourcePins = Object.freeze({
  "lib/auth/apple-review-context.ts": "1c3c7b541222aa7259db1c8fe25e1701682649e9",
  "lib/server/apple/review-admission.ts": "e5da51777d8ac9e0dbb0c7e1e2383b24840f9ddb",
  "ops/apple-review-api-only/materialize.mjs": "4d987df5c64d7d4a298a2cbb8e95746565196f9a",
  "app/api/mobile/review/home-feed/route.ts": "ef079fad94d75b89c3769eeab8496465816ea16e",
  "app/api/mobile/review/cohort/route.ts": "c885dd2ac1c1b068a5e7e7f1a2128136777b16a8",
});
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const blob = bytes => createHash("sha1").update("blob " + bytes.length + "\0").update(bytes).digest("hex");
const fail = () => { throw Error("Isolated review gateway source or project pin unavailable."); };
export function requireProjectPin(id) {
  if (typeof id !== "string" || !/^prj_[A-Za-z0-9]{20,40}$/.test(id) || forbiddenProjects.has(id)) return fail();
  return id;
}
function replaceExact(source, before, after, count = 1) {
  if (source.split(before).length !== count + 1) return fail();
  return source.split(before).join(after);
}
// These transformations apply solely to a generated, separate checkout.
export function isolateSources(context, admission, project) {
  requireProjectPin(project);
  context = replaceExact(context, "hoopcheck-app-review-isolated", "hoopcheck-review-app-gateway", 2);
  admission = replaceExact(admission, "prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz", project);
  admission = replaceExact(admission,
    'requireReviewDatabaseKey(current,env.SUPABASE_SERVICE_ROLE_KEY??"","service",env);',
    'if(env.SUPABASE_SERVICE_ROLE_KEY!==undefined)return deny();');
  return { context, admission };
}
export const proxySource = `import { NextResponse, type NextRequest } from "next/server";
import { reviewAdmission, reviewCohortFor, requireReviewDatabaseKey } from "./lib/server/apple/review-admission";
import { readReviewSession } from "./lib/auth/apple-review-context";
const paths = new Set(["/api/mobile/review/cohort", "/api/mobile/review/home-feed"]);
const forbidden = ["SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEY", "STRIPE_SECRET_KEY",
  "STRIPE_WEBHOOK_SECRET", "MUX_TOKEN_ID", "MUX_TOKEN_SECRET", "APPLE_AUTHORIZATION_VAULT_KEY"];
const deny = () => NextResponse.json({error:"Review unavailable."}, {
  status:403, headers:{"Cache-Control":"private, no-store", "Referrer-Policy":"no-referrer"}
});
export async function proxy(request: NextRequest) {
  try {
    if (forbidden.some(name => process.env[name] !== undefined) ||
        request.signal.aborted || request.method !== "POST" || request.body !== null ||
        !paths.has(request.nextUrl.pathname) ||
        ["cookie","x-hoopcheck-apple-step6-oidc","x-hoopcheck-dm-oidc"].some(h => request.headers.has(h))) return deny();
    const admission = reviewAdmission(process.env);
    if (!admission || request.url !== admission.context.api + request.nextUrl.pathname) return deny();
    reviewCohortFor(admission, process.env);
    requireReviewDatabaseKey(admission, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "", "publishable");
    const token = request.headers.get("authorization")?.match(/^Bearer ([^\\s]{1,16384})$/i)?.[1];
    if (!token || readReviewSession(admission.context, token).owner !== admission.owner) return deny();
    // The two route handlers independently verify live Auth, MFA, session,
    // nonstaff status and the database lease before returning any data.
    return NextResponse.next({request});
  } catch { return deny(); }
}
export const config = { matcher: ["/:path*"] };
`;
function walk(root, dir = "") {
  return readdirSync(join(root, dir), { withFileTypes: true }).flatMap(entry => {
    const path = dir ? dir + "/" + entry.name : entry.name;
    if (entry.isDirectory()) return walk(root, path);
    if (!entry.isFile()) return fail();
    return [path];
  });
}
export function materialize(sourceDir, outputDir, revision) {
  const project = requireProjectPin(PROJECT_ID);
  const source = resolve(sourceDir), output = resolve(outputDir);
  if (!/^[a-f0-9]{40}$/.test(revision) || existsSync(output) ||
      output === source || output.startsWith(source + "/")) return fail();
  const git = args => execFileSync("git", ["-C", source, ...args], {encoding:"utf8"}).trim();
  if (git(["rev-parse","HEAD"]) !== revision || git(["status","--porcelain","--untracked-files=no"])) return fail();
  for (const [path, pin] of Object.entries(sourcePins)) {
    const file = join(source,path);
    if (!lstatSync(file).isFile() || blob(readFileSync(file)) !== pin) return fail();
  }
  const own = readFileSync(fileURLToPath(import.meta.url));
  const ownPath = "ops/app-review-app-gateway/materialize.mjs";
  if (git(["rev-parse",revision+":"+ownPath]) !== blob(own) ||
      blob(own) !== blob(readFileSync(join(source,ownPath)))) return fail();
  const staging = mkdtempSync(join(dirname(output), ".review-gateway-"));
  const artifact = join(staging, "artifact");
  try {
    const original = materializeOriginal(source, artifact, revision);
    const contextPath = "lib/auth/apple-review-context.ts";
    const admissionPath = "lib/server/apple/review-admission.ts";
    const read = path => readFileSync(join(artifact,path), "utf8");
    const write = (path, value) => writeFileSync(join(artifact,path), value);
    const isolated = isolateSources(read(contextPath), read(admissionPath), project);
    write(contextPath, isolated.context);
    write(admissionPath, isolated.admission);
    const keep = new Set(["app/api/mobile/review/cohort/route.ts", "app/api/mobile/review/home-feed/route.ts"]);
    for (const path of original.routes) if (!keep.has(path)) rmSync(join(artifact,path));
    for (const path of ["review-api-only-ordinary-proxy.ts", "lib/server/apple/review-only-proxy.ts",
      "review-api-only-source-manifest.json"]) rmSync(join(artifact,path));
    write("proxy.ts", proxySource);
    const tsconfig = JSON.parse(read("tsconfig.json"));
    tsconfig.include = tsconfig.include.filter(path => path !== "review-api-only-ordinary-proxy.ts");
    write("tsconfig.json", JSON.stringify(tsconfig,null,2) + "\n");
    const paths = walk(artifact).sort();
    const appFiles = paths.filter(path => path.startsWith("app/"));
    if (appFiles.length !== keep.size || appFiles.some(path => !keep.has(path))) return fail();
    const files = Object.fromEntries(paths.map(path => [path,sha256(readFileSync(join(artifact,path)))]));
    const manifest = {kind:"isolated-app-authenticated-review-source", sourceRevision:revision,
      projectId:project, deploymentAuthorized:false, routes:[...keep].sort(), files};
    write("review-app-gateway-manifest.json", JSON.stringify(manifest,null,2) + "\n");
    renameSync(artifact,output);
    return manifest;
  } finally { rmSync(staging,{recursive:true,force:true}); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 5) fail();
  const result = materialize(process.argv[2],process.argv[3],process.argv[4]);
  console.log(JSON.stringify({kind:result.kind, routeCount:result.routes.length, deploymentAuthorized:false}));
}
