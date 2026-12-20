import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {rememberRecoveryEmail,takeRecoveryEmail,rememberSwitchEmail,takeSwitchEmail} from "../src/native/recoveryEmail.ts";
import {loadSwitchEmails,settleSwitchPicker} from "../src/native/accountSwitchPicker.ts";
const session=(id,email)=>({data:{session:{user:{id,email}}}});
test("only a matching session receives the remembered identifiers, excluding its own email",async()=>{
 const saved=async()=>JSON.stringify(["A@example.com","b@example.com"]);
 assert.deepEqual(await loadSwitchEmails("a",saved,async()=>session("a","a@example.com")),["b@example.com"]);
 assert.deepEqual(await loadSwitchEmails("a",saved,async()=>session("other","b@example.com")),[]);
 assert.deepEqual(await loadSwitchEmails("a",saved,async()=>({...session("a","a@example.com"),error:Error("failed")})),[]);
 assert.deepEqual(await loadSwitchEmails("a",saved,async()=>{throw Error("timeout");}),[]);
});
test("invalid session fails fast without waiting for storage; late storage failure is handled",async()=>{
 let rejectSaved,started=false;
 const saved=()=>{started=true;return new Promise((_,reject)=>rejectSaved=reject);};
 assert.deepEqual(await loadSwitchEmails("a",saved,async()=>({data:{session:null}})),[]);
 assert.equal(started,true);
 rejectSaved(Error("late storage failure"));
 await new Promise(resolve=>setImmediate(resolve));
});
test("valid session with unavailable storage offers no remembered identifiers",async()=>{
 assert.deepEqual(await loadSwitchEmails("a",async()=>{throw Error("timeout");},async()=>session("a","a@example.com")),[]);
});
test("a closed, reopened, settled, or different account picker rejects an older completion",()=>{
 const fresh={owner:"a",request:2,emails:null};
 const emails=["b@example.com"];
 assert.equal(settleSwitchPicker(null,"a",1,emails),null);
 assert.equal(settleSwitchPicker(fresh,"a",1,emails),fresh);
 assert.equal(settleSwitchPicker(fresh,"b",2,emails),fresh);
 assert.deepEqual(settleSwitchPicker(fresh,"a",2,emails),{...fresh,emails});
 const settled={...fresh,emails:[]};
 assert.equal(settleSwitchPicker(settled,"a",2,emails),settled);
});
test("settings invalidate picker requests and verify both switch actions before and after push cleanup",()=>{
 const s=readFileSync(new URL("../app/settings.tsx",import.meta.url),"utf8");
 assert.match(s,/function closeSwitchPicker\(\)\{invalidateSwitchPicker\(\);setSwitchPicker\(null\);\}/);
 assert.match(s,/<SettingsRow icon="person-circle-outline" title=\{nativeText\(language,"switchAccount"\)\}[\s\S]*?open=\{openSwitchPicker\}/);
 assert.match(s,/useLayoutEffect\(\(\)=>\{\s*invalidateSwitchPicker\(\);\s*setSwitchPicker\(null\);\s*return invalidateSwitchPicker;/);
 assert.match(s,/if\(pickerRequest\.current===request\)setSwitchPicker\(current=>settleSwitchPicker\(current,owner,request,emails\)\)/);
 assert.match(s,/await verifySwitchOwner\(\);\s*resumePush=await revokeNativeChatPushBeforeSignOut\(\);\s*await verifySwitchOwner\(\);\s*rememberSwitchEmail\(nextEmail\)/);
 assert.match(s,/signOut\(email,switchOwner\)/);
 assert.match(s,/signOut\("",switchOwner\)/);
 assert.match(s,/supabase\.auth\.signOut\(\{scope:"local"\}\)/);
});

test("switching still hands off only the selected email once, independently of recovery",()=>{
 rememberRecoveryEmail("recover@example.com");rememberSwitchEmail(" b@example.com ");
 assert.equal(takeSwitchEmail(),"b@example.com");assert.equal(takeSwitchEmail(),"");
 assert.equal(takeRecoveryEmail(),"recover@example.com");assert.equal(takeRecoveryEmail(),"");
 const signIn=readFileSync(new URL("../app/sign-in.tsx",import.meta.url),"utf8");
 assert.match(signIn,/const selected=takeSwitchEmail\(\)/);
 assert.match(signIn,/if\(selected\)\{setEmail\(selected\);setRemember\(true\);\}/);
});
