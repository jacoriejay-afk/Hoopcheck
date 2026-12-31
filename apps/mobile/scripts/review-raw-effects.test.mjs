import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync,readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import ts from "typescript";
import { getOwnProfile } from "../../../lib/auth/own-profile.ts";
import {createPinnedFixtureLatch} from './review-runtime-pinned-fixture.mjs';
import { ordinaryRawEffects,rawEffectsFor } from "./review-raw-effects-fixture.mjs";
const origin="https://hoopcheck-app-review-isolated-unitfixture-hoopcheck.vercel.app",owner="11111111-1111-4111-8111-111111111111";
const latch=createPinnedFixtureLatch({supabaseUrl:"https://ucbdceaieyenljcwlhnj.supabase.co",supabaseKey:"prod",apiOrigin:"https://hoopcheck.online"},
 {database:"https://oibsppyngtbfaitlxlvl.supabase.co",api:origin,approvedApi:origin,publishableKey:"sb_publishable_disconnected_fixture",approvedPublishableKey:"sb_publishable_disconnected_fixture"});
const review=latch.selectReviewBeforeImport(),held=rawEffectsFor(review);
test("Review cannot invoke any raw effect even with plausible isolated host, owner or file path",async()=>{
 let effects=0;
 const cases=[origin+"/api/profile/"+owner,"https://hoopcheck.online/api/profile/"+owner,"http://review.example.test/api/profile","https://foreign.example/api/a","file:///cache/"+owner+"/draft.json","../foreign","hoopcheck://messages/"+owner,"javascript:alert(1)",owner,"22222222-2222-4222-8222-222222222222"];
 for(const raw of cases){
  const asyncAction=async()=>{effects++;return raw;},syncAction=()=>{effects++;return raw;};
  for(const invoke of [held.guardNativeExternalAction,held.guardNativeRawHttp,held.guardNativeDeviceAction])await assert.rejects(invoke(asyncAction),/isolated review/);
  assert.throws(()=>held.guardNativeFileAccess(syncAction),/isolated review/);
 }
 for(const c of ["device-files","external-navigation","first-party-api","future-unknown"])assert.equal(held.nativeRawCapabilityAllowed(c),false);
 assert.equal(effects,0);
});
test("ordinary adapters preserve original result and promise identity, args and one execution",async()=>{
 const calls=[],args=["https://hoopcheck.online/api/fixture",{method:"POST",headers:{Authorization:"fixture"}}];
 const expected=Promise.resolve("receipt");
 const cb=()=>{calls.push(args);return expected;};
 for(const invoke of [ordinaryRawEffects.guardNativeExternalAction,ordinaryRawEffects.guardNativeRawHttp,ordinaryRawEffects.guardNativeDeviceAction])assert.equal(invoke(cb),expected);
 const file={uri:"file:///cache/ordinary"};assert.equal(ordinaryRawEffects.guardNativeFileAccess(()=>{calls.push(file);return file}),file);
 assert.deepEqual(calls,[args,args,args,file]);assert.equal(await expected,"receipt");
});
test("actual system-intent guard denies external Review path before parser and preserves ordinary target",()=>{
 const src=readFileSync(new URL("../app/+native-intent.tsx",import.meta.url),"utf8");
 const code=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 let parsed=0;
 const load=effects=>{const out={exports:{}};new Function("require","exports","module",code)(name=>name.endsWith("reviewRawEffects")?effects:{nativeDestination:path=>{parsed++;return path;}},out.exports,out);return out.exports;};
 assert.equal(load(held).redirectSystemPath({path:"hoopcheck://messages/"+owner,initial:true}),"/");assert.equal(parsed,0);
 assert.equal(load(ordinaryRawEffects).redirectSystemPath({path:"/feed",initial:true}),"/feed");assert.equal(parsed,1);
});
test("actual source wraps discovered raw outbound calls and file construction; no generic review grant",()=>{
 const root=fileURLToPath(new URL("../",import.meta.url)),files=[];
 function walk(dir){for(const ent of readdirSync(dir,{withFileTypes:true})){const p=path.join(dir,ent.name);if(ent.isDirectory())walk(p);else if(/\.tsx?$/.test(ent.name))files.push(p);}}
 for(const d of ["app","components","src"])walk(path.join(root,d));
 let count=0;
 for(const f of files){
  const src=readFileSync(f,"utf8"),sf=ts.createSourceFile(f,src,ts.ScriptTarget.Latest,true,f.endsWith(".tsx")?ts.ScriptKind.TSX:ts.ScriptKind.TS);
  const rawFetch=new Set(["fetch"]);for(const st of sf.statements){if(!ts.isImportDeclaration(st)||st.moduleSpecifier.text!=="expo/fetch")continue;const b=st.importClause?.namedBindings;if(b&&ts.isNamedImports(b))for(const i of b.elements)if((i.propertyName??i.name).text==="fetch")rawFetch.add(i.name.text);}
  function ancestorGuard(n,expected){for(let p=n.parent;p;p=p.parent)if(ts.isCallExpression(p)&&p.expression.getText()===expected)return true;return false;}
  function visit(n){if(ts.isCallExpression(n)&&["Linking.openURL","Share.share","WebBrowser.openBrowserAsync","Sharing.shareAsync"].includes(n.expression.getText())){assert.ok(ancestorGuard(n,"guardNativeExternalAction"),f+" "+n.expression.getText());count++;}
   if((f.includes("/app/")||f.includes("/components/"))&&ts.isCallExpression(n)&&ts.isIdentifier(n.expression)&&rawFetch.has(n.expression.text)){assert.ok(ancestorGuard(n,"guardNativeRawHttp"),f+" "+n.expression.getText());count++;}
   if(ts.isCallExpression(n)&&/^(?:ImagePicker\.(?:launchImageLibraryAsync|launchCameraAsync|requestCameraPermissionsAsync|requestMediaLibraryPermissionsAsync)|DocumentPicker\.getDocumentAsync|requestRecordingPermissionsAsync)$/.test(n.expression.getText())){assert.ok(ancestorGuard(n,"guardNativeDeviceAction"),f+" "+n.expression.getText());count++;}
   if(src.includes("expo-file-system")&&ts.isNewExpression(n)&&["File","Directory"].includes(n.expression.getText())){assert.ok(ancestorGuard(n,"guardNativeFileAccess")||ancestorGuard(n,"guardNativeExternalAction"),f+" "+n.expression.getText());count++;}
   ts.forEachChild(n,visit);
  }visit(sf);
 }
 assert.ok(count>60);
 const read=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 assert.match(read("../components/HomeCourtside.tsx"),/gameAccess=nativeRawCapabilityAllowed\("first-party-api"\)/);
 assert.match(read("../components/EntitySchedule.tsx"),/allowed = nativeRawCapabilityAllowed\("first-party-api"\)/);
 assert.match(read("../components/StaffReelModeration.tsx"),/if\(!nativeRawCapabilityAllowed\("first-party-api"\)\|\|lock.current/);
 assert.match(read("../src/native/profileEditor.ts"),/guardNativeRawHttp\(\(\)=>getOwnProfile/);
 for(const p of ["../src/native/NativeLanguageProvider.tsx","../components/AccountLanguageSetting.tsx"])assert.match(read(p),/guardNativeRawHttp\(\(\)=>getOwnProfile</,p);
 const passport=read("../components/PlayerPassport.tsx");
 assert.match(passport,/if\(!nativeRawCapabilityAllowed\("data-export"\)\)[\s\S]*?guardNativeRawHttp\(\(\)=>requestNativeAccount/);
 assert.match(passport,/guardNativeFileAccess\(\(\)=>printer.printToFileAsync/);
 assert.match(passport,/guardNativeExternalAction\(\(\)=>sharing.shareAsync/);
 assert.match(read("../app/account/coach-placement.tsx"),/if\(!nativeRawCapabilityAllowed\("data-export"\)[\s\S]*?guardNativeRawHttp\(\(\)=>requestNativeAccount/);
 for(const [p,call] of [["../components/FoundingMemberBadge.tsx","readFoundingMember"],["../components/GroupModerationPanel.tsx","groupModeration"],["../components/LeagueStandings.tsx","readNativeStandings"]])assert.ok(read(p).includes("guardNativeRawHttp(()=>"+call),p);
 for(const [p,call] of [["../app/coaches/[id]/review.tsx","readReviewAccess"],["../app/teams/[id]/review.tsx","readNativeVerifiedSeasons"],["../components/ArenaAttendance.tsx","readArenaVenue"],["../components/ArenaAttendance.tsx","submitArenaCheckIn"],["../app/account/edit.tsx","saveOwnAppearance"],["../app/about.tsx","readServiceObservation"],["../app/account/network.tsx","readPublicNetwork"],["../app/account/network.tsx","readPublicShowcase"]])assert.ok(read(p).includes("guardNativeRawHttp(()=>"+call),p);
 for(const p of ["../components/NativeProfessionalVerification.tsx","../components/NativeClubClaim.tsx"])assert.ok(read(p).includes("guardNativeDeviceAction(()=>picker.getDocumentAsync"),p);
 assert.match(read("../src/native/cameraCapture.ts"),/nativeCameraEnabled = nativeRawCapabilityAllowed\("device-files"\)/);
 assert.doesNotMatch(read("../src/lib/runtimeEnvironment.ts"),/selectReviewBeforeImport\(/);
});

test("root language and language settings profile compatibility is ordinary-only, before any RPC or bearer HTTP fallback",async()=>{
 const calls=[];
 const token="fixture-token";
 const client={auth:{getSession:async()=>({data:{session:{user:{id:owner},access_token:token}}})},
  rpc(name){calls.push(name);return {setHeader(header,value){assert.equal(header,"Authorization");assert.equal(value,"Bearer "+token);return {abortSignal:async()=>({data:null,error:{code:"PGRST202",message:"absent"}})};}};}};
 const compatibility={origin:"https://hoopcheck.online",request:async(url,init)=>{
  calls.push(url);assert.equal(init.headers.Authorization,"Bearer "+token);return Response.json({owner,profile:{id:owner,preferred_language:"en"}});
 }};
 const read=()=>getOwnProfile(client,owner,compatibility);
 await assert.rejects(held.guardNativeRawHttp(read),/isolated review/);
 assert.deepEqual(calls,[]);
 assert.deepEqual(await ordinaryRawEffects.guardNativeRawHttp(read),{data:{id:owner,preferred_language:"en"},error:null});
 assert.deepEqual(calls,["get_own_profile","https://hoopcheck.online/api/mobile/own-profile"]);
});
