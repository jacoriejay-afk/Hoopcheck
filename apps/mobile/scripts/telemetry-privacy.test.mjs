import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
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
 assert.deepEqual(result.exception.values[0].stacktrace.frames[0],{filename:"app:///main.jsbundle",abs_path:"app:///main.jsbundle",lineno:123,colno:9,in_app:true});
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

test("symbolication joins only sanitized bundle frames to matching debug images",()=>{
 const debug_id="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee";
 const bad="https://private.example/personal-private.js?token=private-query";
 const valid="https://private.example/index.bundle?token=private-query";
 const raw=privateEvent({exception:{values:[{type:"Error",stacktrace:{frames:[
  {filename:"/index.bundle",abs_path:valid,lineno:7,colno:3}, {filename:bad,abs_path:bad}
 ]}}]},debug_meta:{images:[
  {type:"sourcemap",code_file:valid,debug_id,untracked:"private-data"},
  {type:"sourcemap",code_file:bad,debug_id},
  {type:"sourcemap",code_file:"app:///main.jsbundle",debug_id},
 ]}});
 assert.equal(raw.exception.values[0].stacktrace.frames[0].abs_path,"/index.bundle");
 assert.deepEqual(raw.debug_meta.images,[{type:"sourcemap",debug_id,code_file:"/index.bundle"}]);
 assert.doesNotMatch(JSON.stringify(raw),/private/);
});

test("root render errors report once and leave a visible retry outside app providers",()=>{
 const source=readFileSync(new URL("../app/_layout.tsx",import.meta.url),"utf8");
 const boundary=source.slice(source.indexOf("export function ErrorBoundary"),source.indexOf("export default Sentry.wrap"));
 assert.match(boundary,/reportedRenderErrors.has\(error\)[\s\S]*reportedRenderErrors.add\(error\)[\s\S]*Sentry.captureException\(error\)/);
 assert.match(boundary,/onLayout=\{hideNativeSplash\}/);
 assert.match(boundary,/accessibilityRole="alert"/);
 assert.match(boundary,/onPress=\{\(\) => void retry\(\)\}/);
 assert.doesNotMatch(boundary,/error\.message|error\.stack/);
});
