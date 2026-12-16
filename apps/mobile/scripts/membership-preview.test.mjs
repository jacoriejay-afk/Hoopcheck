import { APPLE_PRODUCTS } from "../../../lib/billing/apple-products.ts";
import { billingDisclosure, formatUsdReference } from "../../../lib/billing/regional-display.ts";
import { nativeFeatureText } from "../src/native/featureCopy.ts";
import { membershipAccessText } from "../../../lib/mobile-copy/membership-access-copy.ts";
import { nativeText, nativeDirection, nativeLanguageCopy } from "../src/native/languageCopy.ts";
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { act, create } from 'react-test-renderer';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const require=createRequire(import.meta.url);
const source=readFileSync(new URL('../components/MembershipPreview.tsx',import.meta.url),'utf8');
test('membership preview reflects only verified rights, clears on identity loss, and has no purchase controls',async()=>{
 let account={user:{id:'owner',accountType:'fan'},tier:'free',features:{canReadHoopFeed:false,canWriteHoopFeed:false,canUseLiveGameHub:false,canUseLiveGameChat:false,canSwitchBasketballSide:false,canUseFanGroups:true}};
 let language='en';
 const exports={};
 const stubs={'../../../lib/billing/apple-products':{APPLE_PRODUCTS},'../../../lib/billing/regional-display':{billingDisclosure,formatUsdReference},'../src/native/featureCopy':{nativeFeatureText},'../../../lib/mobile-copy/membership-access-copy':{membershipAccessText},'../src/native/languageCopy':{nativeText,nativeDirection},'../src/native/NativeLanguageProvider':{useNativeLanguage:()=>({language})},'react-native':{Text:'Text',View:'View',Pressable:'Pressable',useWindowDimensions:()=>({width:320,fontScale:1.5})},'../src/theme':{useEntryTheme:()=>({spacing:{xs:4,sm:8,md:12},type:{caption:{},body:{}}})},'../src/native/useNativeAccount':{useNativeAccount:()=>({account,loading:false,error:'private upstream code: do not show',retry:()=>{}})},'../src/primitives':{Button:'Button',SectionHeader:'Header'},'./Motion':{Skeleton:'Skeleton'}};
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;
 vm.runInNewContext(code,{exports,require:id=>stubs[id]||require(id)});
 let tree;await act(async()=>{tree=create(React.createElement(exports.MembershipPreview));});
 assert.equal(tree.root.findAllByType('Text').filter(node=>node.props.children==='Included').length,1);
 assert.equal(tree.root.findAllByType('Button').length,0);
 for (const locale of Object.keys(nativeLanguageCopy)) {
  language=locale;
  await act(async()=>tree.update(React.createElement(exports.MembershipPreview)));
  const labels=tree.root.findAllByType('Text').map(node=>node.props.children);
  assert.equal(labels.filter(label=>label===membershipAccessText(locale,'included')).length,1,locale);
  assert.equal(labels.filter(label=>label===membershipAccessText(locale,'excluded')).length,5,locale);
  assert.ok(labels.includes(membershipAccessText(locale,'groups')),locale);
  assert.deepEqual(Array.from(labels.find(Array.isArray)),[nativeText(locale,'accountType'),': ',nativeText(locale,'fan')]);
  assert.equal(tree.root.findAllByType('View')[0].props.style.direction,nativeDirection(locale));
 }
 language='ar';
 for (const [role, expected, hidden] of [
  ['player','playerPremium','fanPremium'],
  ['fan','fanPremium','playerPremium'],
  ['coach','coachPremium','playerPremium'],
  ['manager','coachPremium','playerPremium'],
  ['agent','noPremiumExtra','playerPremium'],
  ['scout','noPremiumExtra','playerPremium'],
  ['club_admin','noPremiumExtra','coachPremium'],
  ['ambassador','roleNotMembership','fanPremium'],
  ['admin','roleNotMembership','playerPremium'],
 ]) {
  account={...account,user:{id:role,accountType:role}};
  await act(async()=>tree.update(React.createElement(exports.MembershipPreview,{showPlanComparison:true})));
  const expand=tree.root.findAllByType('Pressable').find(node=>node.props.accessibilityState?.expanded===false);
  if(expand) await act(async()=>expand.props.onPress());
  const labels=tree.root.findAllByType('Text').map(node=>node.props.children);
  assert.ok(labels.includes(membershipAccessText('ar',expected)),role);
  assert.ok(!labels.includes(membershipAccessText('ar',hidden)),role);
  if (role === "player") assert.ok(labels.includes(membershipAccessText("ar", "countdownMobile")));
  if (role === "fan") assert.ok(labels.includes(membershipAccessText("ar", "fanReviewsAndTrust")));
  assert.equal(tree.root.findAllByType('Button').length,0);
 }
 account=null;await act(async()=>tree.update(React.createElement(exports.MembershipPreview,{showPlanComparison:true})));
 assert.equal(tree.root.findAllByType('Text').filter(node=>node.props.children===membershipAccessText(language,'included')).length,0);
 assert.equal(tree.root.findAllByType('Button')[0].props.children,membershipAccessText(language,'retry'));
 assert.equal(tree.root.findByProps({accessibilityRole:'alert'}).props.children,membershipAccessText(language,'unavailable'));
 assert.doesNotMatch(JSON.stringify(tree.toJSON()),/private upstream code/);
 await act(async()=>tree.unmount());
});

test("each supported language has independently localized membership copy, with safe unknown-language fallback",()=>{
 const keys=["title","description","read","post","games","chat","switch","groups","included","excluded","unavailable","retry","free","status","verified","freeVerified","refresh","compare","playerPro","playerPremium","passportWeb","remindersWeb","fanPro","fanPremium","coachPremium","countdownMobile","fanReviewsAndTrust","noPremiumExtra","roleNotMembership"];
 assert.equal(Object.keys(nativeLanguageCopy).length,19);
 for(const language of Object.keys(nativeLanguageCopy)) {
   for(const key of keys) {
     const value=membershipAccessText(language,key);
     assert.ok(value?.trim(), language+" "+key);
     if(language!=="en") assert.notEqual(value,membershipAccessText("en",key),language+" "+key);
   }
 }
 for (const key of keys) assert.equal(membershipAccessText("__proto__",key),membershipAccessText("en",key));
});
