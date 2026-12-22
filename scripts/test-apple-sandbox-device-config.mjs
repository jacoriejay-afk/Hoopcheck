import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
const source=readFileSync(process.argv[2] ?? new URL("../apps/mobile/app.config.js", import.meta.url), "utf8");
const env={HOOPCHECK_APPLE_SANDBOX_DEVICE:"true",EXPO_PUBLIC_SUPABASE_URL:"https://oibsppyngtbfaitlxlvl.supabase.co",EXPO_PUBLIC_HOOPCHECK_API_URL:"https://sandbox.example.test",HOOPCHECK_APPROVED_APPLE_SANDBOX_API_ORIGIN:"https://sandbox.example.test"};
const config={ios:{},plugins:[],updates:{enabled:true}};
function run(env){const moduleSlot={};runInNewContext(source,{URL,process:{env},module:moduleSlot});return moduleSlot.exports({config});}
assert.equal(run({}).updates.enabled,true);
assert.equal(run(env).updates.enabled,false);
for(const patch of [{EAS_BUILD:"true"},{EAS_BUILD_PROFILE:"production"},{VERCEL_TARGET_ENV:"preview"},{EXPO_PUBLIC_SUPABASE_URL:"https://ucbdceaieyenljcwlhnj.supabase.co"},{EXPO_PUBLIC_HOOPCHECK_API_URL:"https://hoopcheck-nine.vercel.app",HOOPCHECK_APPROVED_APPLE_SANDBOX_API_ORIGIN:"https://hoopcheck-nine.vercel.app"},{EXPO_PUBLIC_HOOPCHECK_API_URL:"https://www.hoopcheck.online",HOOPCHECK_APPROVED_APPLE_SANDBOX_API_ORIGIN:"https://www.hoopcheck.online"},{EXPO_PUBLIC_HOOPCHECK_API_URL:"https://sandbox.example.test/path"},{HOOPCHECK_APPROVED_APPLE_SANDBOX_API_ORIGIN:"https://other.example.test"}])assert.throws(()=>run({...env,...patch}),/Apple Sandbox device QA/);
console.log("10 Apple Sandbox device config assertions passed");
