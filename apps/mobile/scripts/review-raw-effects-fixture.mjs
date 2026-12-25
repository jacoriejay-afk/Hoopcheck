// Use the actual transpiled guard and capability policy; only immutable runtime
// selection is provided by the fixture. Existing platform mocks and ordinary
// behavior assertions remain unchanged.
import { readFileSync } from "node:fs";
import ts from "typescript";
function compile(path, imports) {
 const code=ts.transpileModule(readFileSync(new URL(path,import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const out={exports:{}};new Function("require","exports","module",code)(imports,out.exports,out);return out.exports;
}
const capability=compile("../src/lib/reviewCapabilityBoundary.ts",name=>{throw Error("Unexpected capability dependency "+name);});
const ordinary=Object.freeze({mode:"ordinary",review:null});
export function rawEffectsFor(runtime=ordinary) {
 return compile("../src/native/reviewRawEffects.ts",name=>{
  if(name==="../lib/runtimeEnvironment.ts")return {nativeEnvironment:()=>runtime};
  if(name==="../lib/reviewCapabilityBoundary.ts")return capability;
  throw Error("Unexpected raw effect dependency "+name);
 });
}
export const ordinaryRawEffects=rawEffectsFor();
export const isRawEffectModule=id=>typeof id==="string"&&/(?:^|\/)reviewRawEffects(?:\.ts)?$/.test(id);
