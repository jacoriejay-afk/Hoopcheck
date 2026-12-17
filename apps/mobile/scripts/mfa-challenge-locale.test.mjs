import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import {test} from "node:test";
import vm from "node:vm";
import React from "react";
import {act,create} from "react-test-renderer";
import ts from "typescript";
import {mfaChallengeCopy} from "../../../lib/mobile-copy/mfa-challenge-copy.ts";
import {accountSecurityText} from "../../../lib/mobile-copy/account-security-copy.ts";
import {normalizeMfaEntry} from "../../../lib/auth/normalize-mfa-entry.ts";
import {nativeDirection} from "../src/native/languageCopy.ts";

globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const require=createRequire(import.meta.url);
const source=readFileSync(new URL("../components/MfaChallenge.tsx",import.meta.url),"utf8");
const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;

async function fixture(language,width,platform="ios",hasFactor=true,fail=false){
  const calls=[];
  const exports={};
  const stubs={
    "react-native":{AppState:{addEventListener:()=>({remove(){}})},Platform:{OS:platform},useWindowDimensions:()=>({width}),KeyboardAvoidingView:"KeyboardAvoidingView",Pressable:"Pressable",ScrollView:"ScrollView",Text:"Text",TextInput:"TextInput",View:"View"},
    "react-native-safe-area-context":{SafeAreaView:"SafeAreaView",SafeAreaProvider:"SafeAreaProvider",initialWindowMetrics:null},
    "expo-status-bar":{StatusBar:"StatusBar"},
    "./BrandHeading":{BrandHeading:"BrandHeading"},
    "../src/native/NativeLanguageProvider":{useNativeLanguage:()=>({language})},
    "../src/native/languageCopy":{nativeDirection},
    "../src/theme":{useEntryTheme:()=>({background:"#080808",foreground:"#fff",muted:"#bbb",accent:"#ff5a1f",border:"#444",input:"#222"})},
    "../src/primitives":{Button:"Button"},
    "../src/lib/supabase":{supabase:{auth:{signOut:async opts=>{calls.push(["signOut",opts.scope]);return {error:null};}}}},
    "../../../lib/auth/mfa-core":{verifyTotp:async(_client,owner,factor,code)=>{calls.push(["verify",owner,factor,code]);if(fail)throw Error("fixture");}},
    "../../../lib/auth/normalize-mfa-entry":{normalizeMfaEntry},
  };
  for(const id of ["mfa-challenge-copy","account-security-copy","account-status-copy","device-privacy-copy","settings-alert-copy"]){
    const dep="../../.."+"/lib/mobile-copy/"+id+".ts";
    stubs[dep.slice(0,-3)]=await import(dep);
  }
  vm.runInNewContext(compiled,{exports,require:id=>Object.hasOwn(stubs,id)?stubs[id]:require(id)});
  let tree;
  await act(async()=>{tree=create(React.createElement(exports.MfaChallenge,{state:{owner:"owner",factors:hasFactor?[{verified:true,id:"existing",name:"My registered phone",type:"totp"}]:[]},onVerified:()=>calls.push(["confirmed"])}));});
  return {tree,calls};
}

test("all 19 launch locales contain native MFA copy",()=>{
  const english=mfaChallengeCopy("en");
  for(const code of ["es","fr","de","tr","pt","it","el","ar","ru","az","pl","zh","ja","sr","fi","he","lt","uk"]){
    const localized=mfaChallengeCopy(code);
    assert.notEqual(localized.heading,english.heading);
    assert.notEqual(localized.unavailable,english.unavailable);
    for(const label of Object.values(localized))assert.ok(label.length>0);
  }
  assert.deepEqual(mfaChallengeCopy("unsupported"),english);
});

test("320px Arabic challenge uses protected RTL chrome while only normalized six ASCII digits are submitted",async()=>{
  const {tree,calls}=await fixture("ar",320);
  try {
    assert.equal(tree.root.findByType("BrandHeading").props.children,mfaChallengeCopy("ar").heading);
    assert.equal(tree.root.findByType("BrandHeading").props.style.writingDirection,"rtl");
    assert.equal(tree.root.findByType("SafeAreaView").props.style.flex,1);
    assert.equal(tree.root.findByType("KeyboardAvoidingView").props.behavior,"padding");
    assert.equal(tree.root.findByType("ScrollView").props.contentContainerStyle.paddingHorizontal,16);
    const input=tree.root.findByType("TextInput");
    assert.equal(input.props.accessibilityLabel,accountSecurityText("ar","Six-digit authenticator code"));
    assert.equal(input.props.style.writingDirection,"ltr");
    assert.equal(input.props.style.direction,"ltr");
    const verify=()=>tree.root.findAllByType("Button").find(button=>!button.props.secondary);
    assert.equal(verify().props.disabled,true);
    await act(async()=>input.props.onChangeText("١٢٣٤٥"));
    assert.equal(verify().props.disabled,true);
    await act(async()=>input.props.onChangeText("١٢۳۴٥٦"));
    assert.equal(verify().props.disabled,false);
    await act(async()=>verify().props.onPress());
    assert.deepEqual(calls,[["verify","owner","existing","123456"],["confirmed"]]);
  } finally {await act(async()=>tree.unmount());}
});

test("Hebrew failure and no-factor fallback do not unlock or expose raw auth errors",async()=>{
  const failed=await fixture("he",360,"android",true,true);
  await act(async()=>failed.tree.root.findByType("TextInput").props.onChangeText("123456"));
  await act(async()=>failed.tree.root.findAllByType("Button")[0].props.onPress());
  assert.deepEqual(failed.calls,[["verify","owner","existing","123456"]]);
  const alert=failed.tree.root.findByProps({accessibilityRole:"alert"}).props;
  assert.match(alert.children,/הקוד/);
  await act(async()=>failed.tree.unmount());
  const absent=await fixture("he",360,"android",false);
  assert.equal(absent.tree.root.findAllByType("TextInput").length,0);
  assert.ok(absent.tree.root.findAllByType("Text").some(node=>node.props.children===mfaChallengeCopy("he").unavailable));
  await act(async()=>absent.tree.root.findByType("Button").props.onPress());
  assert.deepEqual(absent.calls,[["signOut","local"]]);
  await act(async()=>absent.tree.unmount());
});
