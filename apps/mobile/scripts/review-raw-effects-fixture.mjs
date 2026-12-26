// Use actual guard and capability source with an injected immutable runtime.
// The standalone Node 22 shelf workflow intentionally installs no npm packages:
// use its built-in type stripper, not the TypeScript package.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
function moduleBody(relative, expectedImports) {
 const source=readFileSync(new URL(relative,import.meta.url),"utf8");
 const imports=source.match(/^import[^\r\n]*;\r?\n/gm)??[];
 assert.deepEqual(imports.map(line=>line.trim()),expectedImports,"Unexpected fixture source dependency; review the injection.");
 const body=stripTypeScriptTypes(source.replace(/^import[^\r\n]*;\r?\n/gm,"")).replace(/^export function /gm,"function ");
 assert.doesNotMatch(body,/^(?:import|export)\s/m,"Unexpected module syntax; review the injection.");
 return body;
}
const capabilityBody=moduleBody("../src/lib/reviewCapabilityBoundary.ts",[
 'import type { NativeRuntimeEnvironment } from "./runtimeEnvironmentCore.ts";',
]);
const capability=new Function(capabilityBody+"\nreturn {nativeCapabilityAllowed,requireNativeCapability};")();
const rawBody=moduleBody("../src/native/reviewRawEffects.ts",[
 'import { nativeEnvironment } from "../lib/runtimeEnvironment.ts";',
 'import { requireNativeCapability, nativeCapabilityAllowed, type ReviewUnsupportedCapability } from "../lib/reviewCapabilityBoundary.ts";',
 'import type { NativeRuntimeEnvironment } from "../lib/runtimeEnvironmentCore.ts";',
]);
const create=new Function("nativeEnvironment","requireNativeCapability","nativeCapabilityAllowed",rawBody+
 "\nreturn {invokeOrdinaryEffect,guardNativeExternalAction,guardNativeRawHttp,guardNativeFileAccess,nativeRawCapabilityAllowed,guardNativeDeviceAction};");
const ordinary=Object.freeze({mode:"ordinary",review:null});
export function rawEffectsFor(runtime=ordinary) {
 return create(()=>runtime,capability.requireNativeCapability,capability.nativeCapabilityAllowed);
}
export const ordinaryRawEffects=rawEffectsFor();
export const isRawEffectModule=id=>typeof id==="string"&&/(?:^|\/)reviewRawEffects(?:\.ts)?$/.test(id);
