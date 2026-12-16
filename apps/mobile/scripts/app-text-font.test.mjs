import test from "node:test";
import assert from "node:assert/strict";
import {appTextFont} from "../src/native/appTextFont.ts";

test("mobile screen copy uses the installed family and preserves hierarchy",()=>{
 assert.equal(appTextFont(true,"Find a team",{}),"HCBarlow");
 assert.equal(appTextFont(true,"Club name",{weight:"600"}),"HCBarlowSemi");
 assert.equal(appTextFont(true,"Recruiter HQ",{heading:true}),"HCBarlowCondensed");
 assert.equal(appTextFont(true,"Special title",{weight:"900"}),null);
});
test("brand overrides, inline style inheritance, and unavailable script glyphs stay native",()=>{
 for(const [ready,text,options] of [
  [false,"Text",{}],[true,null,{}],[true,"Text",{inherited:true}],
  [true,"Text",{explicit:true}],[true,"Text",{italic:true}],
  [true,"أهلا",{}],[true,"日本語",{}],[true,"Roster 🏀",{}],
 ]) assert.equal(appTextFont(ready,text,options),null);
 assert.equal(appTextFont(true,"Źródło i Çelik",{}),"HCBarlow");
});

test("real text wrapper forwards accessibility and scaling props and leaves nested type intact",async()=>{
 const {default:React}=await import("react");
 const {act,create}=await import("react-test-renderer");
 const {readFileSync}=await import("node:fs");
 const {createRequire}=await import("node:module");
 const {default:ts}=await import("typescript");
 const {default:vm}=await import("node:vm");
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const code=ts.transpileModule(readFileSync(new URL("../components/AppText.tsx",import.meta.url),"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 const require=createRequire(import.meta.url),exports={};
 const ready=React.createContext(false);
 const flatten=s=>Array.isArray(s)?Object.assign({},...s.flat(Infinity).filter(Boolean)):s;
 const stubs={"react-native":{Text:"Text",StyleSheet:{flatten}},"../src/editorialType":{EditorialFontReady:ready},"../src/native/appTextFont":{appTextFont}};
 vm.runInNewContext(code,{exports,require:key=>Object.hasOwn(stubs,key)?stubs[key]:require(key)});
 const AppText=exports.AppText;
 let tree;
 await act(async()=>{tree=create(React.createElement(ready.Provider,{value:true},
  React.createElement(React.Fragment,null,
   React.createElement(AppText,{testID:"header",accessibilityRole:"header",allowFontScaling:true,style:{fontFamily:"System",fontSize:21}},"Recruiting"),
   React.createElement(AppText,{testID:"parent",style:{fontFamily:"HoopCheckDisplay"}},React.createElement(AppText,{testID:"child"},"Pinned")),
   React.createElement(AppText,{testID:"rtl",style:{writingDirection:"rtl"}},"أهلا")
  )))});
 const node=id=>tree.root.findAllByType("Text").find(x=>x.props.testID===id);
 assert.equal(flatten(node("header").props.style).fontFamily,"HCBarlowCondensed");
 assert.equal(node("header").props.allowFontScaling,true);
 assert.equal(flatten(node("header").props.style).fontSize,21);
 assert.equal(flatten(node("parent").props.style).fontFamily,"HoopCheckDisplay");
 assert.equal(node("child").props.style,undefined);
 assert.equal(node("rtl").props.style.writingDirection,"rtl");
 assert.equal(node("rtl").props.style.fontFamily,undefined);
 await act(async()=>tree.unmount());
});

test("verification screen separates its content heading from the navigation title",async()=>{
 const {readFileSync}=await import("node:fs");
 const screen=readFileSync(new URL("../app/account/verification.tsx",import.meta.url),"utf8");
 assert.match(screen,/accessibilityRole="header"[^\n]*ft\("Identity verification"\)/);
 assert.equal((screen.match(/ft\("Identity verification"\)/g)??[]).length,1);
 assert.doesNotMatch(screen,/HOOPCHECK VERIFIED/);
 assert.match(screen,/verificationStatusLabel\(status\)/);
});
