import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { runInNewContext } from "node:vm";
import { PROJECT_ID, requireProjectPin, isolateSources, proxySource, materialize } from "./materialize.mjs";

const root = resolve(fileURLToPath(new URL("../../", import.meta.url)));
const read = path => readFileSync(resolve(root,path),"utf8");
const project = "prj_11111111111111111111"; // synthetic, never a deployment
const context = read("lib/auth/apple-review-context.ts");
const admission = read("lib/server/apple/review-admission.ts");

test("project pin is source-owned and rejects existing projects", () => {
  assert.equal(PROJECT_ID,null);
  for (const id of [null,"", "prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz",
    "prj_E9zgRLvBt6FcxgwNZ0q9USmrup7s","prj_TalEGlZgWszUAeot43ivOICtkbAZ"])
    assert.throws(()=>requireProjectPin(id));
  assert.equal(requireProjectPin(project),project);
  assert.throws(()=>materialize(".","/unused-review-gateway","0".repeat(40)));
});
test("transforms only exact reviewed source shapes", () => {
  const result = isolateSources(context,admission,project);
  assert.match(result.context,/hoopcheck-review-app-gateway-/);
  assert.doesNotMatch(result.context,/hoopcheck-app-review-isolated/);
  assert.match(result.admission,new RegExp(project));
  assert.doesNotMatch(result.admission,/prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz/);
  assert.match(result.admission,/if\(env\.SUPABASE_SERVICE_ROLE_KEY!==undefined\)return deny\(\);/);
  assert.throws(()=>isolateSources(context+"hoopcheck-app-review-isolated",admission,project));
  assert.throws(()=>isolateSources(context,admission.replace("prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz","changed"),project));
});
test("source inputs remain pinned to reviewed Git blobs", () => {
  const pins = {
    "lib/auth/apple-review-context.ts":"1c3c7b541222aa7259db1c8fe25e1701682649e9",
    "lib/server/apple/review-admission.ts":"e5da51777d8ac9e0dbb0c7e1e2383b24840f9ddb",
    "ops/apple-review-api-only/materialize.mjs":"4d987df5c64d7d4a298a2cbb8e95746565196f9a",
    "app/api/mobile/review/home-feed/route.ts":"ef079fad94d75b89c3769eeab8496465816ea16e",
    "app/api/mobile/review/cohort/route.ts":"c885dd2ac1c1b068a5e7e7f1a2128136777b16a8",
  };
  for (const [path,pin] of Object.entries(pins)) {
    const bytes=Buffer.from(read(path));
    assert.equal(createHash("sha1").update("blob "+bytes.length+"\0").update(bytes).digest("hex"),pin,path);
  }
});
test("generated proxy permits only exact signed-session requests", async () => {
  const code = proxySource.replace(/^import .*;\n/gm,"").replace("export async function proxy(request: NextRequest)","async function proxy(request)")
    .replace("export const config","const config") + "\nproxy;";
  const env = {NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY:"fixture"};
  const deps = {
    process:{env}, NextResponse:{json:()=>({status:403}),next:()=>({status:200})},
    reviewAdmission:()=>({context:{api:"https://example.invalid"},owner:"owner"}),
    reviewCohortFor:()=>({}), requireReviewDatabaseKey:()=>{},
    readReviewSession:(_ctx,token)=>({owner:token==="valid"?"owner":"other"}),
  };
  const proxy=runInNewContext(code,deps);
  const path="/api/mobile/review/home-feed";
  const request=(p=path,method="POST",headers={authorization:"Bearer valid"},body=null)=>({
    nextUrl:{pathname:p.split("?")[0]},url:"https://example.invalid"+p,method,body,
    signal:{aborted:false},headers:new Headers(headers),
  });
  assert.equal((await proxy(request())).status,200);
  assert.equal((await proxy(request("/api/mobile/review/cohort"))).status,200);
  for (const req of [request("/api/membership"),request(path+"?x=1"),request(path,"GET"),
    request(path,"POST",{}),request(path,"POST",{authorization:"Bearer wrong"}),
    request(path,"POST",{authorization:"Bearer valid",cookie:"session=x"}),request(path,"POST",undefined,"body")])
    assert.equal((await proxy(req)).status,403);
  env.SUPABASE_SERVICE_ROLE_KEY="forbidden";
  assert.equal((await proxy(request())).status,403);
});
