import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,existsSync} from 'node:fs';import {createRequire} from 'node:module';import vm from 'node:vm';import ts from 'typescript';import React from 'react';import {act,create} from 'react-test-renderer';import {courtsideFeatures} from '../src/native/courtsideFeatures.ts';
globalThis.IS_REACT_ACT_ENVIRONMENT=true;const require=createRequire(import.meta.url);
test('ordinary builds keep undeployed contracts disabled',()=>{for(const key of ['teamRosterHistory','rosterOpportunities','careerStatistics','playerAchievements'])assert.equal(courtsideFeatures[key],false);});
for(const [file,name,props] of [['PlayerCareer','PlayerCareer',{playerId:'11111111-1111-4111-8111-111111111111',viewer:{id:'11111111-1111-4111-8111-111111111111',accountType:'player'}}]]){
 test(`${name} disabled state makes no candidate database reads`,async()=>{
  let calls=0;const exports={};
  const stubs={'../../../lib/career/spotlight':{careerSpotlightCopy:()=>{throw Error('disabled spotlight copy');},careerSpotlightCountry:()=>{throw Error('disabled spotlight lookup');}},'../src/native/NativeLanguageProvider':{useNativeLanguage:()=>({language:'en'})},'react-native':{Text:'Text',View:'View'},'expo-router':{useRouter:()=>({})},'../src/theme':{useEntryTheme:()=>({spacing:{sm:8,md:12,lg:16,xl:24},type:{}})},'../src/primitives':{SectionHeader:'Header',Button:'Button',PressableCard:'Card'},'./Motion':{Skeleton:'Skeleton'},'../src/native/courtsideFeatures':{courtsideFeatures:{teamRosterHistory:false,rosterOpportunities:false,careerStatistics:false}},'../src/native/useNativeAccount':{useNativeAccount:()=>({account:{user:{id:'11111111-1111-4111-8111-111111111111',accountType:'player'}},loading:false})},'../src/native/useActiveScreen':{useActiveScreen:()=>true},'../src/native/playerProfiles':{canBrowsePlayers:()=>true},'../src/native/visibleCareer':{readVisibleCareer:()=>{calls++;throw Error('forbidden');}},'../src/countryFlag':{countryFlag:()=>{throw Error('disabled country flag');}},'../src/native/careerSummary':{summarizeCareer:()=>{throw Error('disabled');},careerCountryStamps:()=>{throw Error('disabled country stamps');}},'../src/lib/supabase':{supabase:{from:()=>{calls++;throw Error('forbidden');},auth:{getSession:()=>{calls++;throw Error('forbidden');}}}}};
  const code=ts.transpileModule(readFileSync(new URL(`../components/${file}.tsx`,import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText;vm.runInNewContext(code,{exports,AbortController,setTimeout,clearTimeout,require:id=>stubs[id]||require(id)});
  let tree;await act(async()=>{tree=create(React.createElement(exports[name],props));});assert.equal(calls,0);assert.equal(tree.root.findAllByType('Skeleton').length,0);await act(async()=>tree.unmount());
 });
}

test("retired roster flags cannot restore retired capabilities",()=>{
 const source=readFileSync(new URL("../src/native/courtsideFeatures.ts",import.meta.url),"utf8");
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
 for(const value of ["true","false","1",undefined]){
  const exports={};
  vm.runInNewContext(code,{exports,process:{env:{EXPO_PUBLIC_HOOPCHECK_ROSTER_OPPORTUNITIES_ENABLED:value,EXPO_PUBLIC_HOOPCHECK_ROSTER_HISTORY_ENABLED:value}}});
  const f=exports.courtsideFeatures;
  assert.equal(f.rosterOpportunities,false);
  assert.equal(f.teamRosterHistory,false);assert.equal(f.careerStatistics,false);assert.equal(f.teamRoster,false);
 }
});

test("retired native roster research screens are absent",()=>{for(const file of ["TeamRoster","WomensLinkedPlayers"])assert.equal(existsSync(new URL("../components/"+file+".tsx",import.meta.url)),false);});

test("passport-specific rollout does not restore retired roster capabilities",()=>{
 const source=readFileSync(new URL("../src/native/courtsideFeatures.ts",import.meta.url),"utf8");
 const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
 const exports={};
 vm.runInNewContext(code,{exports,process:{env:{EXPO_PUBLIC_HOOPCHECK_CAREER_PASSPORT_ENABLED:"true"}}});
 assert.equal(exports.courtsideFeatures.careerStatistics,true);
 for(const key of ["teamRosterHistory","rosterOpportunities","teamRoster"]) assert.equal(exports.courtsideFeatures[key],false);
});
