import {readFile} from "node:fs/promises";
import ts from "typescript";
const allowed=new Set(["priority-alerts","alert-preferences","announcement","runtime","push-delivery","push-registration","push-tap","push-worker","push-scheduler"].map(name=>new URL("../lib/admin-ops/"+name+".ts",import.meta.url).href));
allowed.add(new URL("../lib/admin-health/core.ts",import.meta.url).href);
for (const name of ["announcementRefreshGate","awaitAbortable"]) allowed.add(new URL("../apps/mobile/src/native/"+name+".ts",import.meta.url).href);
export async function load(url,context,nextLoad){
 if(!allowed.has(url))return nextLoad(url,context);
 const result=ts.transpileModule(await readFile(new URL(url),"utf8"),{fileName:new URL(url).pathname,compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022},reportDiagnostics:true});
 if(result.diagnostics?.some(d=>d.category===ts.DiagnosticCategory.Error))throw Error("Admin test TypeScript compilation failed");
 return {format:"module",source:result.outputText,shortCircuit:true};
}
