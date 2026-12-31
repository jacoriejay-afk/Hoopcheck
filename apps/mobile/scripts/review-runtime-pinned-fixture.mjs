// Disconnected test helper. Never imported by app code. Simulates a future
// independently reviewed STATIC source literal by compiling a private copy
// of the actual runtime module, not by injecting approval into the live latch.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import ts from 'typescript';
import * as reviewCore from '../../../lib/auth/apple-review-context.ts';
export const REVIEW_FIXTURE_ORIGIN='https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app';
export const REVIEW_FIXTURE_PUBLIC_KEY='sb_publishable_disconnected_fixture';
export function compilePinnedFixtureLatch(pin){
 const source=readFileSync(new URL('../src/lib/runtimeEnvironmentCore.ts',import.meta.url),'utf8');
 const marker='return null; // REVIEWED_NATIVE_ORIGIN_PIN_NOT_AUTHORIZED';
 assert.equal(source.split(marker).length,2);
 const replaced=source.replace(marker,'return Object.freeze('+JSON.stringify(pin)+');');
 const js=ts.transpileModule(replaced,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const out={exports:{}};
 new Function('require','exports','module',js)(name=>{
  assert.equal(name,'../../../../lib/auth/apple-review-context.ts');
  return reviewCore;
 },out.exports,out);
 return out.exports.createNativeRuntimeLatch;
}
export function fixtureOriginPin(origin=REVIEW_FIXTURE_ORIGIN,publishableKey=REVIEW_FIXTURE_PUBLIC_KEY){
 return Object.freeze({version:2,database:reviewCore.REVIEW_SUPABASE_ORIGIN,origin,deploymentId:'dpl_UnitNativeReviewed123456',finalAttestationSha256:'a'.repeat(64),publishableKey});
}
export const createPinnedFixtureLatch=compilePinnedFixtureLatch(fixtureOriginPin());
