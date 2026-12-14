import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
import vm from "node:vm";
import {awaitAbortable} from "../src/native/awaitAbortable.ts";
const source=readFileSync(new URL("../src/native/travelMode.ts",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const exports={};
vm.runInNewContext(code,{exports,Date,Error,AbortController,setTimeout,clearTimeout,require:id=>id.endsWith("/contracts")?{NATIVE2_ENABLED:{travelMode:false}}:id.endsWith("/policies")?{normalizeCountryCode:v=>/^[A-Z]{2}$/.test(v.trim().toUpperCase())?v.trim().toUpperCase():null}:id.endsWith("readDeadline")?{readWithDeadline:fn=>fn()}:id.endsWith("awaitAbortable")?{awaitAbortable}:undefined});
const owner="11111111-1111-4111-8111-111111111111";
test("manual travel opt-in and opt-out never contain location history",()=>{
 const value=exports.manualTravelPayload(owner,true," az ");
 assert.equal(JSON.stringify(value),JSON.stringify({user_id:owner,enabled:true,country_code:"AZ",selection_mode:"manual"}));
 assert.equal(exports.manualTravelPayload(owner,false,"AZ").country_code,null);
 assert.throws(()=>exports.manualTravelPayload(owner,true,"Azerbaijan"));
 assert.throws(()=>exports.manualTravelPayload("bad",true,"AZ"));
 assert.throws(()=>exports.parseManualTravel({enabled:true,country_code:"AZ",selection_mode:"foreground"}));
 assert.equal(exports.parseManualTravel(null).enabled,false);
});
test("disabled feature rejects reads and writes before accessing the database",async()=>{
 const db=new Proxy({}, {get(){throw Error("unexpected database access")}});
 await assert.rejects(exports.readManualTravel(db,owner,new AbortController().signal,()=>true),/not available/);
 await assert.rejects(exports.saveManualTravel(db,owner,true,"AZ",()=>true),/not available/);
 const ui=readFileSync(new URL("../app/account/travel-mode.tsx",import.meta.url),"utf8");
 assert.match(ui,/if\(!NATIVE2_ENABLED\.travelMode\)return/);
 assert.doesNotMatch(ui,/expo-location|requestForegroundPermissions|requestBackgroundPermissions/);
});

test("manual travel can be explicitly configured in a release candidate without opening other native features",()=>{
 const contractsSource=readFileSync(new URL("../src/lib/native2/contracts.ts",import.meta.url),"utf8");
 const compiled=ts.transpileModule(contractsSource,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 for(const flag of [undefined,"false","TRUE","1"," true ","true"]){
  const exports={};
  vm.runInNewContext(compiled,{exports,process:{env:{EXPO_PUBLIC_HOOPCHECK_MANUAL_TRAVEL_ENABLED:flag}}});
  assert.equal(exports.NATIVE2_ENABLED.travelMode,flag==="true");
  for(const other of ["arenaCheckIn","highlightCamera","verificationVideo"])assert.equal(exports.NATIVE2_ENABLED[other],false);
 }
});
