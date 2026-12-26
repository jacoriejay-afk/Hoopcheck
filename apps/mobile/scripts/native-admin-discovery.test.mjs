import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import ts from "typescript";

const source=readFileSync(new URL("../components/AdminDiscovery.tsx",import.meta.url),"utf8");
const gate=source.slice(source.indexOf("async function verifyStaff"),source.indexOf("function useStaffOwner"));
const code=ts.transpileModule(gate,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const run=new Function("ctx","with(ctx){"+code+";return verifyStaff('owner', new AbortController().signal);}");
function fixture({level="aal2",staff=true,active=true,owner=false,confirmed=true,changed=false}={}){
 const rpcCalls=[];
 const data={is_current_user_admin_or_moderator:staff,confirm_active_account_session:active,is_approved_claim_owner:owner};
 return {rpcCalls,ctx:{
  AbortController,readWithDeadline:read=>read(),
  readStableMfaSession:async()=>({token:"fixture",assurance:{level,required:level!=="aal2",expiresAt:Date.now()+60_000}}),
  supabase:{auth:{getUser:async()=>({data:{user:{id:"owner",email_confirmed_at:confirmed?"confirmed":null}}}),getSession:async()=>({data:{session:{user:{id:"owner"},access_token:changed?"switched":"fixture"}}})},
   rpc(name){rpcCalls.push(name);return {setHeader(key,value){assert.equal(key,"Authorization");assert.equal(value,"Bearer fixture");return {abortSignal:async()=>({data:data[name],error:null})};}};}},
 }};
}
test("native Admin requires a staff role, confirmed email, active account session and AAL2",async()=>{
 assert.deepEqual(await run(fixture().ctx),{uid:"owner",owner:false});
 assert.deepEqual(await run(fixture({owner:true}).ctx),{uid:"owner",owner:true});
 for(const options of [{level:"aal1"},{staff:false},{active:false},{confirmed:false},{changed:true}]) {
  const f=fixture(options);assert.equal(await run(f.ctx),null);
  if(options.level==="aal1")assert.deepEqual(f.rpcCalls,[]);
 }
});
test("website tools use fixed paths after a fresh native check with no auth handoff",()=>{
 const links=source.slice(source.indexOf("const staffLinks"),source.indexOf("type ToolPath"));
 assert.equal([...links.matchAll(/"\/admin\//g)].length,6);
 assert.match(source,/const origin="https:\/\/hoopcheck\.online"/);
 assert.match(source,/if\(path!=="\/admin"&&!staffLinks.some/);
 assert.match(source,/const fresh=await verifyStaff\(uid,controller.signal\)[\s\S]*?await guardNativeExternalAction\(\(\)=>Linking.openURL\(origin\+path\)\)/);
 assert.match(source,/staff.owner\?<Button secondary onPress=\{\(\)=>router.push\("\/account\/owner-hq"\)\}/);
});
