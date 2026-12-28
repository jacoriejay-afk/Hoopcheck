import test from "node:test";
import assert from "node:assert/strict";
import {countryFlag,countryChoices} from "../src/countryFlag.ts";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("the own Career Passport surfaces its self-reported current club and opens targeted edit without activating private claims",()=>{
 const profile=read("app/players/[id].tsx"),claims=read("app/account/career-history.tsx"),editor=read("app/account/edit.tsx");
 assert.match(profile,/player.id === viewerId && accountType === "player" && account\?\.user.id === viewerId/);
 assert.match(profile,/Current team · Self-reported/);
 assert.match(profile,/pathname:"\/account\/edit",params:\{section:"career"\}/);
 assert.match(editor,/requestedSection==="career"&&profile\?\.account_type==="player"/);
 assert.match(editor,/canShow&&careerEntry\?<View[^>]*>.*\{currentTeamControls\}/);
 assert.match(claims,/nativeCareerClaimsEnabled\?<Intake[\s\S]*?:<ScrollView[\s\S]*?<CurrentCareerPassport/);
 assert.match(claims,/nativeVerifiedRosterEnabled\?<VerifiedClubRoster/);
});
test("directory selections only write to the existing profile draft and preserve manual typing",()=>{
 const editor=read("app/account/edit.tsx"),picker=read("components/CurrentTeamPicker.tsx"),browser=read("scripts/verify-profile-editor-browser.cjs");
 assert.match(editor,/accessibilityLabel=\{fieldNames.current_team\}[^\n]+onChangeText=\{value=>change\("current_team",value\)\}/);
 assert.match(editor,/onSelect=\{chooseCurrentTeam\}/);
 assert.match(editor,/setDraft\(JSON.stringify\(\{ \.\.\.values, current_team: name, free_agent: name \? false : values.free_agent \}\)\)/);
 assert.match(picker,/!active \|\| controller.signal.aborted/);
 assert.match(picker,/onSelect\(row.name.trim\(\)\)/);
 assert.doesNotMatch(picker,/\.rpc\(|\.insert\(|\.update\(|\/api\/career/);
 assert.match(browser,/assert.equal\(writes.length,0,'Selecting a directory label only changes the signed-owner draft'\)/);
});

test("the real picker searches both directories automatically and accepts a result on the first tap",async()=>{
 const {default:React}=await import("react"),{act,create}=await import("react-test-renderer");
 const {default:ts}=await import("typescript"),{createRequire}=await import("node:module");
 const require=createRequire(import.meta.url),exports={},calls=[],selected=[];
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const stubs={
  "react-native":{Keyboard:{dismiss(){}},KeyboardAvoidingView:"KeyboardAvoidingView",Platform:{OS:"ios"},Modal:"Modal",Pressable:"Pressable",ScrollView:"ScrollView",TextInput:"TextInput",View:"View"},
  "react-native-safe-area-context":{SafeAreaProvider:"SafeAreaProvider",SafeAreaView:"SafeAreaView"},"@expo/vector-icons":{Ionicons:"Ionicons"},
  "./AppText":{AppText:"Text"},"./NativePageHeader":{NativePageHeader:"NativePageHeader"},
  "../src/primitives":{Button:"Button"},"../src/lib/supabase":{supabase:{}},
  "../src/theme":{useEntryTheme:()=>({radius:{control:8}})},
  "../src/native/directorySearch":{cleanDirectorySearch:value=>value.trim(),searchDirectory:async(_db,query,players,_offset,signal,_filters,kind)=>{
   calls.push({query,players,kind,aborted:signal.aborted});
   return [{kind,rows:[{id:"catalog-club",name:kind==="women"?"  Fixture Tigers ":"Other Tigers",country:"Portugal"}],failed:false}];
  }},
 };
 new Function("exports","require",ts.transpileModule(read("components/CurrentTeamPicker.tsx"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(exports,id=>stubs[id]||require(id));
 let tree;await act(async()=>{tree=create(React.createElement(exports.CurrentTeamPicker,{disabled:false,offline:false,currentTeam:"Previously selected",onSelect:name=>selected.push(name)}));});
 const option=label=>tree.root.findAllByType("Pressable").find(node=>node.findAllByType("Text").some(text=>text.props.children===label));
 const launch=option("Choose from team directory");
 assert.ok(launch);
 assert.equal(launch.props.accessibilityLabel,"Choose from team directory");
 await act(async()=>launch.props.onPress());
 assert.equal(tree.root.findByType("TextInput").props.value,"Previously selected");
 await act(async()=>{
  tree.root.findByType("TextInput").props.onChangeText("Tigers");
 });
 await act(async()=>new Promise(resolve=>setTimeout(resolve,275)));
 assert.deepEqual(selected,[]);
 assert.deepEqual(calls,["teams","women"].map(kind=>({query:"Tigers",players:false,kind,aborted:false})));
 assert.equal(tree.root.findByType("ScrollView").props.keyboardShouldPersistTaps,"handled");
 const women=option("  Fixture Tigers ");
 assert.ok(women);
 await act(async()=>women.props.onPress());
 assert.deepEqual(selected,["Fixture Tigers"]);
 await act(async()=>option("Choose from team directory").props.onPress());
 await act(async()=>option("Clear current team").props.onPress());
 assert.deepEqual(selected,["Fixture Tigers",""]);
 assert.equal(tree.root.findAllByType("TextInput").length,0);
 await act(async()=>tree.unmount());
});

test("short option lists are searchable and selection can be cleared while filtering", async () => {
 const {default:React}=await import("react"),{act,create}=await import("react-test-renderer");
 const {default:ts}=await import("typescript"),{createRequire}=await import("node:module");
 const require=createRequire(import.meta.url),exports={},selected=[];
 let dismissed=0;
 const stubs={
  "react-native":{Keyboard:{dismiss(){dismissed++}},KeyboardAvoidingView:"KeyboardAvoidingView",Platform:{OS:"ios"},Modal:"Modal",Pressable:"Pressable",ScrollView:"ScrollView",FlatList:({data,renderItem,ListEmptyComponent})=>React.createElement("FlatList",null,data.length?data.map((item,index)=>renderItem({item,index})):ListEmptyComponent),TextInput:"TextInput",View:"View"},
  "react-native-safe-area-context":{SafeAreaView:"SafeAreaView"},"@expo/vector-icons":{Ionicons:"Ionicons"},
  "./AppText":{AppText:"Text"},"./NativePageHeader":{NativePageHeader:"NativePageHeader"},
  "../src/theme":{useEntryTheme:()=>({radius:{control:8},type:{metadata:{}}})},
  "../src/countryFlag":{countryFlag},
 };
 new Function("exports","require",ts.transpileModule(read("components/ProfileOptionPicker.tsx"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(exports,id=>stubs[id]||require(id));
 let tree;await act(async()=>{tree=create(React.createElement(exports.ProfileOptionPicker,{label:"Position",value:"PG",disabled:false,options:[{value:"PG",label:"Point guard"},{value:"C",label:"Center"}],onSelect:value=>selected.push(value)}));});
 const button=label=>tree.root.findAllByType("Pressable").find(node=>node.props.accessibilityLabel===label);
 await act(async()=>button("Position").props.onPress());
 await act(async()=>tree.root.findByType("TextInput").props.onChangeText(" PG "));
 const radios=tree.root.findAllByType("Pressable").filter(node=>node.props.accessibilityRole==="radio");
 assert.equal(radios.length,1);
 assert.equal(radios[0].props.accessibilityState.checked,true);
 await act(async()=>button("Clear position").props.onPress());
 assert.deepEqual(selected,[""]);
 assert.equal(dismissed,1);
 assert.equal(tree.root.findAllByType("Modal").length,0);
 await act(async()=>tree.unmount());
});

test("native country picker delegates the complete catalogue to a bounded list without eager row creation",async()=>{
 const {default:ts}=await import("typescript"),exports={},slots=[],selected=[];
 let index=0,dismissed=0;
 const jsx=(type,props,key)=>({type,props,key});
 const platform={OS:"ios"};
 const stubs={
  react:{useState(initial){const slot=index++;if(!(slot in slots))slots[slot]=initial;return [slots[slot],next=>{slots[slot]=typeof next==="function"?next(slots[slot]):next;}];}},
  "react/jsx-runtime":{jsx,jsxs:jsx,Fragment:"Fragment"},
  "react-native":{Keyboard:{dismiss(){dismissed++;}},Platform:platform,FlatList:"FlatList",ScrollView:"ScrollView",KeyboardAvoidingView:"KeyboardAvoidingView",Modal:"Modal",Pressable:"Pressable",TextInput:"TextInput",View:"View"},
  "react-native-safe-area-context":{SafeAreaView:"SafeAreaView"},"@expo/vector-icons":{Ionicons:"Ionicons"},
  "./AppText":{AppText:"Text"},"./NativePageHeader":{NativePageHeader:"NativePageHeader"},
  "../src/theme":{useEntryTheme:()=>({radius:{control:8},type:{metadata:{}}})},"../src/countryFlag":{countryFlag},
 };
 new Function("exports","require",ts.transpileModule(read("components/ProfileOptionPicker.tsx"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(exports,id=>{assert.ok(stubs[id],id);return stubs[id];});
 const options=countryChoices.map(country=>({value:country.name,label:country.name}));
 assert.ok(options.length>100);
 const props={label:"Nationality",value:options[0].value,options,disabled:false,onSelect:value=>selected.push(value)};
 const render=()=>{index=0;return exports.ProfileOptionPicker(props);};
 const nodes=(tree)=>Array.isArray(tree)?tree.flatMap(nodes):tree&&typeof tree==="object"?[tree,...nodes(tree.props?.children)]:[];
 const find=(tree,predicate)=>nodes(tree).find(predicate);
 const button=(tree,label)=>find(tree,node=>node.type==="Pressable"&&node.props.accessibilityLabel===label);
 const radios=tree=>nodes(tree).filter(node=>node.type==="Pressable"&&node.props.accessibilityRole==="radio");
 let tree=render();button(tree,"Nationality").props.onPress();tree=render();
 assert.equal(radios(tree).length,0,"native must not eagerly create every catalogue row");
 const list=()=>find(tree,node=>node.type==="FlatList").props;
 assert.equal(list().data.length,options.length);
 assert.equal(list().initialNumToRender,16);
 assert.equal(list().keyboardShouldPersistTaps,"handled");
 assert.equal(list().keyboardDismissMode,"interactive");
 assert.equal(list().keyExtractor(options.at(-1)),options.at(-1).value);
 const first=list().renderItem({item:options[0],index:0});
 assert.equal(first.props.accessibilityState.checked,true);
 const input=()=>find(tree,node=>node.type==="TextInput").props;
 input().onChangeText("no-such-country-fixture");tree=render();
 assert.equal(list().data.length,0);
 assert.equal(list().ListEmptyComponent.props.children,"No matching options.");
 const last=options.at(-1);
 input().onChangeText(last.label);tree=render();
 const match=list().data.find(item=>item.value===last.value);
 assert.ok(match,"filter retains even a country outside the initial render window");
 list().renderItem({item:match,index:0}).props.onPress();
 tree=render();assert.deepEqual(selected,[last.value]);assert.equal(dismissed,1);
 assert.equal(find(tree,node=>node.type==="Modal"),undefined);
 // The unchanged web path keeps its existing ScrollView and complete rows.
 platform.OS="web";button(tree,"Nationality").props.onPress();tree=render();
 assert.equal(radios(tree).length,options.length);
 assert.equal(find(tree,node=>node.type==="ScrollView").props.keyboardShouldPersistTaps,"handled");
});
