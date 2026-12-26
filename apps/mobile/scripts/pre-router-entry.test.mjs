import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
const source=rel=>readFileSync(new URL(rel,import.meta.url),'utf8');
test('actual app entry freezes runtime before Expo Router loads',()=>{
 assert.equal(JSON.parse(source('../package.json')).main,'pre-router-entry.js');
 assert.deepEqual(source('../pre-router-entry.js').match(/^import .+;$/gm),['import "./src/lib/runtimeEnvironment.ts";','import "expo-router/entry";']);
 assert.match(source('../src/lib/runtimeEnvironment.ts'),/runtime\.read\(\);\s*export const nativeEnvironment = runtime\.read;/);
 assert.doesNotMatch(source('../src/lib/runtimeEnvironment.ts'),/selectReviewBeforeImport\s*\(/);
});
test('actual native environment retains ordinary raw config and freezes it',async()=>{
 process.env.EXPO_PUBLIC_SUPABASE_URL=' https://ordinary.example.test ';
 process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY='synthetic-key';
 process.env.EXPO_PUBLIC_HOOPCHECK_API_URL=' https://api.example.test/ ';
 const mod=await import('../src/lib/runtimeEnvironment.ts');
 assert.deepEqual(Object.keys(mod),['nativeEnvironment']);
 const actual=mod.nativeEnvironment();
 assert.deepEqual(actual,{supabaseUrl:' https://ordinary.example.test ',supabaseKey:'synthetic-key',apiOrigin:' https://api.example.test/ ',mode:'ordinary',review:null});
 assert.ok(Object.isFrozen(actual));
 process.env.EXPO_PUBLIC_SUPABASE_URL='https://foreign.example.test';
 assert.equal(mod.nativeEnvironment(),actual);
});
