import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { test } from "node:test";
import ts from "typescript";
const require = createRequire(import.meta.url);
function load(path) {
  const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
  const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } });
  const exports = {};
  new Function("exports", "require", outputText)(exports, name=>{
    if(name==="../../../lib/server/apple/review-admission")return load("lib/server/apple/review-admission.ts");
    if(name==="./review-cohort-proof")return load("lib/server/apple/review-cohort-proof.ts");
    if(name==="../../auth/apple-review-context")return load("lib/auth/apple-review-context.ts");
    return require(name);
  });
  return exports;
}
const { parseNativeCaptchaMessage, NATIVE_CAPTCHA_URL, nativeCaptchaUrl } = load("apps/mobile/src/native/captchaMessage.ts");
const envelope = (status, token) => JSON.stringify({type:"hoopcheck-captcha",version:1,status,...(token === undefined ? {} : {token})});
test("only exact challenge URL can deliver a token", () => {
  assert.deepEqual(parseNativeCaptchaMessage(NATIVE_CAPTCHA_URL, envelope("token","fixture")), {status:"token",token:"fixture"});
  for (const url of ["http://hoopcheck.online/auth/native-captcha","https://hoopcheck.online.evil.example/auth/native-captcha",NATIVE_CAPTCHA_URL+"?token=fixture",NATIVE_CAPTCHA_URL+"#fragment","https://hoopcheck.online/login"]) assert.equal(parseNativeCaptchaMessage(url,envelope("token","fixture")),null);
});
test("rejects malformed, oversized, ambiguous and unknown messages", () => {
  for (const value of ["not-json","null","[]",envelope("token",""),envelope("token","two words"),envelope("token","x".repeat(2049)),envelope("expired","unexpected"),envelope("other"),JSON.stringify({type:"hoopcheck-captcha",version:2,status:"token",token:"fixture"}),JSON.stringify({type:"hoopcheck-captcha",version:1,status:"token",token:"fixture",redirect:"https://evil.example"})]) assert.equal(parseNativeCaptchaMessage(NATIVE_CAPTCHA_URL,value),null);
});
test("expiration and error carry no token", () => {
  for (const status of ["expired","error"]) assert.deepEqual(parseNativeCaptchaMessage(NATIVE_CAPTCHA_URL,envelope(status)),{status});
});
test("hosted challenge stays off by default and rejects unsafe configuration", async () => {
  const { GET } = load("app/auth/native-captcha/route.ts");
  const previousEnabled=process.env.HOOPCHECK_NATIVE_CAPTCHA_ENABLED, previousKey=process.env.NEXT_PUBLIC_AUTH_TURNSTILE_SITE_KEY;
  try {
    delete process.env.HOOPCHECK_NATIVE_CAPTCHA_ENABLED;
    process.env.NEXT_PUBLIC_AUTH_TURNSTILE_SITE_KEY="fixture-key";
    assert.equal(GET(new Request(NATIVE_CAPTCHA_URL)).status,503);
    process.env.HOOPCHECK_NATIVE_CAPTCHA_ENABLED="true";
    process.env.NEXT_PUBLIC_AUTH_TURNSTILE_SITE_KEY='<script>';
    assert.equal(GET(new Request(NATIVE_CAPTCHA_URL)).status,503);
    process.env.NEXT_PUBLIC_AUTH_TURNSTILE_SITE_KEY="fixture-key";
    const response=GET(new Request(NATIVE_CAPTCHA_URL));
    assert.equal(response.status,200);
    assert.match(response.headers.get("Cache-Control"),/no-store/);
    assert.equal(response.headers.get("Referrer-Policy"),"no-referrer");
    const csp=response.headers.get("Content-Security-Policy");
    assert.match(csp,/default-src 'none'/);
    assert.match(csp,/frame-ancestors 'none'/);
    const html=await response.text();
    assert.match(html,/ReactNativeWebView/);
    assert.match(html,/postMessage/);
    assert.match(html,/fixture-key/);
    const nonce=/nonce="([^"]+)"/.exec(html)[1];
    assert.ok(csp.includes("'nonce-"+nonce+"'"));
    assert.ok(!html.includes("localStorage") && !html.includes("document.cookie") && !html.includes("location.href"));
  } finally {
    if(previousEnabled===undefined) delete process.env.HOOPCHECK_NATIVE_CAPTCHA_ENABLED; else process.env.HOOPCHECK_NATIVE_CAPTCHA_ENABLED=previousEnabled;
    if(previousKey===undefined) delete process.env.NEXT_PUBLIC_AUTH_TURNSTILE_SITE_KEY; else process.env.NEXT_PUBLIC_AUTH_TURNSTILE_SITE_KEY=previousKey;
  }
});

test("Review native challenge accepts only pinned isolated origin and still requires Supabase provider verification",async()=>{
 const {createAppleReviewContext}=load("lib/auth/apple-review-context.ts"),{GET}=load("app/auth/native-captcha/route.ts");
 const database="https://oibsppyngtbfaitlxlvl.supabase.co",api="https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app",context=createAppleReviewContext({enabled:true,database,api,approvedApi:api});
 const challenge=nativeCaptchaUrl(context);assert.equal(challenge,api+"/auth/native-captcha");
 assert.deepEqual(parseNativeCaptchaMessage(challenge,envelope("token","fixture"),context),{status:"token",token:"fixture"});
 for(const url of [NATIVE_CAPTCHA_URL,challenge+"?x=1",challenge+"#fragment",api+".evil.example/auth/native-captcha"])assert.equal(parseNativeCaptchaMessage(url,envelope("token","fixture"),context),null);
 assert.equal(parseNativeCaptchaMessage(challenge,envelope("token","fixture")),null);
 const fixture={HOOPCHECK_APP_REVIEW_BILLING_ENABLED:"true",HOOPCHECK_APP_REVIEW_ACCOUNT_ID:"11111111-1111-4111-8111-111111111111",HOOPCHECK_APP_REVIEW_EXPIRES_AT:new Date(Date.now()+3600000).toISOString(),HOOPCHECK_APP_REVIEW_API_ORIGIN_MODE:"vercel-generated-deployment-v1",VERCEL_PROJECT_ID:"prj_nqCdQMFikf7zxFcV2HRyNknoy9Lz",VERCEL_DEPLOYMENT_ID:"dpl_UnitImmutableFixture123456",VERCEL_URL:new URL(api).hostname,NEXT_PUBLIC_SUPABASE_URL:database,APPLE_IAP_ENABLED:"true",APPLE_IAP_ENVIRONMENT:"Sandbox",VERCEL_ENV:"preview",VERCEL_TARGET_ENV:"preview",HOOPCHECK_APP_REVIEW_CAPTCHA_ENABLED:"true",NEXT_PUBLIC_APP_REVIEW_TURNSTILE_SITE_KEY:"review-fixture-key",NEXT_PUBLIC_AUTH_TURNSTILE_SITE_KEY:"ordinary-fixture-key",HOOPCHECK_NATIVE_CAPTCHA_ENABLED:"true"};
 const previous=Object.fromEntries(Object.keys(fixture).map(k=>[k,process.env[k]]));
 try{
  Object.assign(process.env,fixture);
  const response=GET(new Request(challenge));assert.equal(response.status,200);const html=await response.text();assert.match(html,/review-fixture-key/);assert.doesNotMatch(html,/ordinary-fixture-key/);assert.match(response.headers.get("Content-Security-Policy"),/frame-ancestors 'none'/);
  for(const url of [NATIVE_CAPTCHA_URL,challenge+"?x=1",api+".evil.example/auth/native-captcha"])assert.equal(GET(new Request(url)).status,503);
  for(const [name,value] of [["HOOPCHECK_APP_REVIEW_CAPTCHA_ENABLED","false"],["NEXT_PUBLIC_APP_REVIEW_TURNSTILE_SITE_KEY",undefined],["NEXT_PUBLIC_APP_REVIEW_TURNSTILE_SITE_KEY","ordinary-fixture-key"],["APPLE_IAP_ENVIRONMENT","Production"],["VERCEL_ENV","production"],["HOOPCHECK_APP_REVIEW_EXPIRES_AT",new Date(Date.now()-1000).toISOString()],["HOOPCHECK_APP_REVIEW_BILLING_ENABLED","false"]]){
   value===undefined?delete process.env[name]:process.env[name]=value;assert.equal(GET(new Request(challenge)).status,503,name);process.env[name]=fixture[name];
  }
 }finally{for(const [name,value] of Object.entries(previous))value===undefined?delete process.env[name]:process.env[name]=value;}
});
