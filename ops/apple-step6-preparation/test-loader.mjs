// Test-only Node20 compatibility. Normal CI already installs locked TypeScript.
// Do not register a general TS loader; only this preparation runtime's exact
// reviewed TS dependencies may be compiled.
import * as nodeModule from "node:module";
import {isMainThread} from "node:worker_threads";
import {readFile} from "node:fs/promises";
if(isMainThread)nodeModule.register(import.meta.url,import.meta.url);
const allowed=new Set([
 "lib/server/account-deletion-orchestrator.ts",
 "lib/server/account-deletion-cleanup.ts",
 "lib/server/account-deletion-production-scope.ts",
 "lib/server/account-deletion-native2-absence.ts",
 "lib/server/account-deletion-storage-catalog.ts",
 "lib/server/account-deletion-billing-evidence.ts",
 "lib/billing/apple-products.ts",
 "lib/billing/play-products.ts",
 "lib/stripe-key-mode.ts",
].map(name=>new URL("../../"+name,import.meta.url).href));
export async function load(url,context,nextLoad){
 if(!allowed.has(url))return nextLoad(url,context);
 const source=await readFile(new URL(url),"utf8");
 // Node >=22 exposes the native strip API. Node20 uses the exact same
 // locked TypeScript transpile pattern already used by admin fixture CI.
 if(typeof nodeModule.stripTypeScriptTypes==="function")return {format:"module",source:nodeModule.stripTypeScriptTypes(source),shortCircuit:true};
 const {default:ts}=await import("typescript");
 const result=ts.transpileModule(source,{fileName:new URL(url).pathname,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
 if(result.diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error))throw Error("Exact prep test TypeScript compilation failed.");
 return {format:"module",source:result.outputText,shortCircuit:true};
}
