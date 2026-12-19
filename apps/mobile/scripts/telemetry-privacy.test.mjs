import {test} from "node:test";
import assert from "node:assert/strict";
import {privateEvent} from "../src/native/telemetryPrivacy.ts";

test("fatal telemetry preserves fixed JS category, handled bit and bundled source coordinates only",()=>{
 const result=privateEvent({level:"fatal",release:"online.hoopcheck.app@0.2.0+28",dist:"28",user:{id:"private-user"},
  exception:{values:[{type:"TypeError",value:"private-message",mechanism:{type:"private-path",handled:false,data:{token:"private-token"}},stacktrace:{frames:[
   {filename:"app:///main.jsbundle",lineno:123,colno:9,in_app:true,function:"private-function"},
   {filename:"file:///personal-private/source.js",lineno:4,vars:{token:"private-token"}}
  ]}}]},breadcrumbs:[{message:"private-breadcrumb"}]});
 assert.equal(result.level,"fatal");
 assert.equal(result.exception.values[0].type,"TypeError");
 assert.equal(result.exception.values[0].value,"App error — content redacted");
 assert.deepEqual(result.exception.values[0].mechanism,{type:"generic",handled:false});
 assert.deepEqual(result.exception.values[0].stacktrace.frames[0],{filename:"app:///main.jsbundle",lineno:123,colno:9,in_app:true});
 assert.equal(result.exception.values[0].stacktrace.frames[1].filename,undefined);
 assert.doesNotMatch(JSON.stringify(result),/private-|personal-private/);
});

test("custom class names and nonboolean handled metadata never leave the device",()=>{
 const result=privateEvent({exception:{values:[
  {type:"PersonNameCustomException",mechanism:{handled:"private-id"}},
  {type:"ReferenceError",mechanism:{handled:true,payload:"private-claim"}}
 ]}});
 assert.deepEqual(result.exception.values.map(x=>[x.type,x.mechanism]),[["Error",undefined],["ReferenceError",{type:"generic",handled:true}]]);
 assert.doesNotMatch(JSON.stringify(result),/PersonNameCustomException|private-id|private-claim/);
});
