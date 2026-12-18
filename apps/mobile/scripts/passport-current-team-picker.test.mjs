import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("the own Career Passport surfaces its self-reported current club and opens targeted edit without activating private claims",()=>{
 const profile=read("app/players/[id].tsx"),claims=read("app/account/career-history.tsx"),editor=read("app/account/edit.tsx");
 assert.match(profile,/player.id === viewerId && accountType === "player" && account\?\.user.id === viewerId/);
 assert.match(profile,/Current team · Self-reported/);
 assert.match(profile,/pathname:"\/account\/edit",params:\{section:"career"\}/);
 assert.match(editor,/requestedSection==="career"&&profile\?\.account_type==="player"/);
 assert.match(editor,/canShow&&careerEntry\?<View[^>]*>.*\{currentTeamControls\}/);
 assert.match(claims,/!nativeCareerClaimsEnabled\?<ScrollView/);
 assert.match(claims,/nativeVerifiedRosterEnabled\?<VerifiedClubRoster/);
});
test("directory selections only write to the existing profile draft and preserve manual typing",()=>{
 const editor=read("app/account/edit.tsx"),picker=read("components/CurrentTeamPicker.tsx"),browser=read("scripts/verify-profile-editor-browser.cjs");
 assert.match(editor,/accessibilityLabel=\{fieldNames.current_team\}[^\n]+onChangeText=\{value=>change\("current_team",value\)\}/);
 assert.match(editor,/onSelect=\{name=>change\("current_team",name\)\}/);
 assert.match(picker,/searchDirectory\(supabase,query,false,\{\[kind\]:nextOffset\},controller.signal,\{\},kind\)/);
 assert.match(picker,/controller.signal.aborted\|\|request.current!==controller/);
 assert.match(picker,/onSelect\(row.name.trim\(\)\)/);
 assert.doesNotMatch(picker,/\.rpc\(|\.insert\(|\.update\(|\/api\/career/);
 assert.match(browser,/assert.equal\(writes.length,0,'Selecting a directory label only changes the signed-owner draft'\)/);
});

test("the real picker searches the chosen directory and only populates the editor draft",async()=>{
 const {default:React}=await import("react"),{act,create}=await import("react-test-renderer");
 const {default:ts}=await import("typescript"),{createRequire}=await import("node:module");
 const require=createRequire(import.meta.url),exports={},calls=[],selected=[],browse=[];
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const stubs={
  "react-native":{TextInput:"TextInput",View:"View"},"./AppText":{AppText:"Text"},
  "../src/primitives":{Button:"Button"},"../src/lib/supabase":{supabase:{}},
  "../src/theme":{useEntryTheme:()=>({radius:{control:8}})},
  "../src/native/teamDirectory":{teamDirectoryQuery:(_db,women)=>({range:(from,to)=>({abortSignal:async signal=>{
   browse.push({women,from,to,aborted:signal.aborted});
   return {data:[{id:"browse-club",name:"Directory Club",country:"Portugal"}]};
  }})})},
  "../src/native/directorySearch":{DIRECTORY_SEARCH_PAGE_SIZE:6,cleanDirectorySearch:value=>value.trim(),searchDirectory:async(_db,query,players,offset,signal,_filters,kind)=>{
   calls.push({query,players,kind,offset:offset[kind],aborted:signal.aborted});
   return [{kind,rows:[{id:"catalog-club-"+offset[kind],name:"  Fixture Tigers ",country:"Portugal"}],failed:false,hasMore:offset[kind]===0}];
  }},
 };
 new Function("exports","require",ts.transpileModule(read("components/CurrentTeamPicker.tsx"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(exports,id=>stubs[id]||require(id));
 let tree;await act(async()=>{tree=create(React.createElement(exports.CurrentTeamPicker,{disabled:false,offline:false,onSelect:name=>selected.push(name)}));});
 const press=async label=>{const button=tree.root.findAllByType("Button").find(node=>node.props.children===label);assert.ok(button);assert.ok(!button.props.disabled);await act(async()=>button.props.onPress());};
 await press("Choose from team directory");await press("Women’s teams");
 await press("Browse teams");assert.deepEqual(browse,[{women:true,from:0,to:6,aborted:false}]);
 await act(async()=>tree.root.findByType("TextInput").props.onChangeText("Tigers"));
 await press("Search teams");assert.deepEqual(selected,[]);
 await press("More teams");
 assert.deepEqual(calls,[0,6].map(offset=>({query:"Tigers",players:false,kind:"women",offset,aborted:false})));
 const option=tree.root.findAllByType("Button").find(node=>Array.isArray(node.props.children)&&node.props.children.join("").includes("Fixture Tigers"));
 assert.ok(option,JSON.stringify(tree.root.findAllByType("Button").map(node=>node.props.children)));await act(async()=>option.props.onPress());assert.deepEqual(selected,["Fixture Tigers"]);
 assert.equal(tree.root.findAllByType("TextInput").length,0);await act(async()=>tree.unmount());
});
