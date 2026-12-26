import { ordinaryRawEffects, rawEffectsFor, isRawEffectModule } from "./review-raw-effects-fixture.mjs";
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
test("production exposes existing community and private cover clients",()=>{
 const env=JSON.parse(read("../eas.json")).build.production.env;
 for(const key of ["EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED","EXPO_PUBLIC_HOOPGROUPS_PRIVATE_ACCESS_ENABLED","EXPO_PUBLIC_HOOPGROUPS_DIRECTORY_ENABLED","EXPO_PUBLIC_HOOPCHECK_PRIVATE_COVERS_ENABLED"])assert.equal(env[key],"true");
});
test("profile cover shortcut is unconditional and reads owner scoped state",()=>{
 assert.match(read("../app/account.tsx"),/accessibilityLabel="Edit cover photo and appearance"/);
 assert.match(read("../app/account/edit.tsx"),/requestedSection==="cover"/);
 assert.match(read("../components/PrivateCoverPhoto.tsx"),/previous\?\.owner===owner\?previous:null/);
 assert.match(read("../components/PrivateCoverPhoto.tsx"),/event==="SIGNED_OUT"\|\|session\?\.user.id!==owner/);
});
test("edit cover fills its clipped frame without a padded percentage box, and only the avatar overlaps",()=>{
 const editor=read("../app/account/edit.tsx"),cover=read("../components/PrivateCoverPhoto.tsx");
 const card=editor.slice(editor.indexOf('accessibilityLabel="Edit member cover and style"'),editor.indexOf('<View style={{display:section==="photo"'));
 assert.match(card,/height:coverHeight,borderRadius:theme\.radius\.card,backgroundColor:theme\.entityHero\.background,overflow:"hidden"\}/);
 assert.match(card,/position:"absolute",top:10,end:10/);
 assert.match(card,/<View style=\{\{marginHorizontal:12,flexDirection:"row",gap:12,alignItems:"flex-start"\}\}>/);
 assert.match(card,/Edit profile photo[^\n]+style=\{\{marginTop:-30,width:64/);
 assert.match(card,/paddingTop:2\}\}><Text testID="profile-draft-name-preview"/);
 assert.match(cover,/if\(!edit\)return uri\?<Image[^\n]+resizeMode="cover" style=\{StyleSheet.absoluteFill\}/);
 assert.match(editor,/edit visible=\{section==="cover"\}/);
});

test("hidden cover editor makes no duplicate private request, opens on demand and preserves selected draft",async()=>{
 const {default:React}=await import("react"),{act,create}=await import("react-test-renderer");
 const {default:ts}=await import("typescript"),{createRequire}=await import("node:module");
 const require=createRequire(import.meta.url),exports={};let reads=0,selected=0;
 let runtime={mode:"ordinary",review:null};
 globalThis.IS_REACT_ACT_ENVIRONMENT=true;
 const owner="11111111-1111-4111-8111-111111111111";
 const envKey="EXPO_PUBLIC_HOOPCHECK_PRIVATE_COVERS_ENABLED",old=process.env[envKey];
 const stubs={
  "../src/lib/runtimeEnvironment":{nativeEnvironment:()=>runtime},
  "react-native":{Image:"Image",StyleSheet:{absoluteFill:{position:"absolute",top:0,left:0,right:0,bottom:0}},Text:"Text",View:"View"},
  "expo/fetch":{fetch:()=>{throw Error("unexpected fetch");}},
  "../../../lib/auth/profile-cover-photo":{ownCoverPhoto:async(_db,id,_url,_key,op)=>{assert.equal(id,owner);assert.equal(op,"read");reads++;return "https://fixture.invalid/cover";}},
  "../src/lib/supabase":{supabase:{auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),getSession:async()=>({data:{session:{user:{id:owner}}}})}}},
  "../src/native/mediaSelection":{chooseCoverPhotoSource:async()=>{selected++;return{uri:"file:///fixture-cover.jpg",width:900,height:600};},centerCrop:()=>({originX:0,originY:150,width:900,height:300})},
  "../src/native/cameraCapture":{discardCameraFile:()=>{}},
  "../src/theme":{useEntryTheme:()=>({radius:{card:12},type:{section:{}},muted:"#999",foreground:"#fff"})},
  "../src/primitives":{Button:"Button"},"../src/native/useActiveScreen":{useActiveScreen:()=>true},
 };
 let tree;
 try{
  process.env[envKey]="true";
  new Function("exports","require",ts.transpileModule(read("../components/PrivateCoverPhoto.tsx"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(exports,id=>isRawEffectModule(id)?ordinaryRawEffects:stubs[id]||require(id));
  const element=visible=>React.createElement(exports.PrivateCoverPhoto,{owner,edit:true,visible});
  await act(async()=>{tree=create(element(false));});assert.equal(reads,0);
  await act(async()=>tree.update(element(true)));assert.equal(reads,1);
  await act(async()=>tree.root.findAllByType("Button").find(n=>n.props.children==="Change photo").props.onPress());
  assert.equal(selected,1);assert.ok(tree.root.findAllByType("Button").some(n=>n.props.children==="Apply photo"));
  await act(async()=>tree.update(element(false)));assert.equal(reads,1);
  await act(async()=>tree.update(element(true)));assert.equal(reads,2);
  assert.ok(tree.root.findAllByType("Button").some(n=>n.props.children==="Apply photo"));
  await act(async()=>tree.unmount());tree=null;
  // Compile a fresh immutable Review context as the actual module would be
  // loaded. Neither private cover reads nor photo selection may be exposed.
  runtime={mode:"apple-review",review:{}};const held={};
  new Function("exports","require",ts.transpileModule(read("../components/PrivateCoverPhoto.tsx"),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX}}).outputText)(held,id=>isRawEffectModule(id)?rawEffectsFor(runtime):stubs[id]||require(id));
  await act(async()=>{tree=create(React.createElement(held.PrivateCoverPhoto,{owner,edit:true,visible:true}));});
  assert.equal(tree.toJSON(),null);assert.equal(reads,2);assert.equal(selected,1);
 }finally{if(tree)await act(async()=>tree.unmount());if(old===undefined)delete process.env[envKey];else process.env[envKey]=old;}
});
