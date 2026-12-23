import {readFileSync,existsSync} from "node:fs";
import {runInNewContext} from "node:vm";
import path from "node:path";
import {fileURLToPath} from "node:url";
import test from "node:test";
import assert from "node:assert/strict";
import {launchAccountCopy,launchAccountText,launchPurchaseText} from "../lib/mobile-copy/launch-account-copy.ts";
import {regionalBillingCopy} from "../lib/billing/regional-display.ts";
test("all 19 languages share complete privacy labels and purchase templates",()=>{
 assert.deepEqual(Object.keys(launchAccountCopy).sort(),Object.keys(regionalBillingCopy).sort());
 for(const [language,row] of Object.entries(launchAccountCopy)){
  assert.deepEqual(Object.keys(row),Object.keys(launchAccountCopy.en));
  for(const text of Object.values(row))assert.ok(text.trim());
  const renewal=launchAccountText(language,"appleRenewal");assert.ok(renewal.includes("Apple"));assert.ok(renewal.includes("24"));
  for(const trial of [true,false]){
   const copy=launchPurchaseText(language,trial,"5,99 €","6 months");
   assert.ok(copy.includes("5,99 €"));assert.ok(copy.includes("6 months"));assert.doesNotMatch(copy,/\{(?:price|period)\}/);
  }
 }
 assert.equal(launchAccountText("constructor","access"),"Access my data");
 assert.equal(launchPurchaseText("en",false,"5,99 €","month"),"5,99 € every month. No free trial.");
});

test("Metro watches every shared root translation catalog without explicitly adding root node_modules",()=>{
 const mobile=fileURLToPath(new URL("../apps/mobile/",import.meta.url));
 const lib=path.resolve(mobile,"../../lib");const root=path.dirname(lib), copy=path.join(lib,"mobile-copy");const sentinel=path.resolve(mobile,"fixture-existing-watch");
 const sandbox={__dirname:mobile,module:{exports:{}},require(name){if(name==="node:path")return path;if(name==="@sentry/react-native/metro")return {getSentryExpoConfig:()=>({watchFolders:[sentinel]})};throw Error("Unexpected config dependency "+name);}};
 runInNewContext(readFileSync(path.join(mobile,"metro.config.js"),"utf8"),sandbox);
 const folders=sandbox.module.exports.watchFolders;assert.ok(folders.includes(sentinel));assert.ok(folders.includes(copy));assert.ok(!folders.includes(lib)&&!folders.includes(root)&&!folders.includes(path.join(root,"node_modules")));
 for(const name of ["launch-account-copy","camera-editor-copy","chat-controls-copy","chat-safety-copy","feed-composer-copy","feed-report-copy","group-access-copy","reel-editor-copy"]){assert.ok(existsSync(path.join(copy,name+".ts")),name);}
});

test("Apple purchase screen uses localized paid-only renewal disclosure",()=>{
 const screen=readFileSync(new URL("../apps/mobile/app/membership.tsx",import.meta.url),"utf8");
 assert.ok(screen.includes('launchAccountText(language,"appleRenewal")'));
 assert.doesNotMatch(screen,/A trial is available only once per user/);
});
