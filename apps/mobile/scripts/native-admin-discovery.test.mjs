import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {test} from "node:test";
import ts from "typescript";

const source=readFileSync(new URL("../components/AdminDiscovery.tsx",import.meta.url),"utf8");
const gate=source.slice(source.indexOf("async function verifyStaff"),source.indexOf("function useStaffOwner"));
const code=ts.transpileModule(gate,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const run=new Function("ctx","adminOnly","with(ctx){"+code+";return verifyStaff('owner', new AbortController().signal,adminOnly);}");
function fixture({level="aal2",staff=true,active=true,owner=false,confirmed=true,changed=false,adminRole="admin"}={}){
 const rpcCalls=[];
 const data={is_current_user_admin_or_moderator:staff,confirm_active_account_session:active,is_approved_claim_owner:owner,get_current_user_admin_role:adminRole};
 return {rpcCalls,ctx:{
  AbortController,readWithDeadline:read=>read(),
  readStableMfaSession:async()=>({token:"fixture",assurance:{level,required:level!=="aal2",expiresAt:Date.now()+60_000}}),
  supabase:{auth:{getUser:async()=>({data:{user:{id:"owner",email_confirmed_at:confirmed?"confirmed":null}}}),getSession:async()=>({data:{session:{user:{id:"owner"},access_token:changed?"switched":"fixture"}}})},
   rpc(name){rpcCalls.push(name);return {setHeader(key,value){assert.equal(key,"Authorization");assert.equal(value,"Bearer fixture");return {abortSignal:async()=>({data:data[name],error:null})};}};}},
 }};
}
test("native Admin requires a staff role, confirmed email, active account session and AAL2",async()=>{
 assert.deepEqual(await run(fixture().ctx),{uid:"owner",owner:false,admin:true});
 assert.deepEqual(await run(fixture({owner:true}).ctx),{uid:"owner",owner:true,admin:true});
 for(const options of [{level:"aal1"},{staff:false},{active:false},{confirmed:false},{changed:true}]) {
  const f=fixture(options);assert.equal(await run(f.ctx),null);
  if(options.level==="aal1")assert.deepEqual(f.rpcCalls,[]);
 }
});
test("Settings Admin entry opens its native screen and requires administrator verification",async()=>{
 const settings=readFileSync(new URL("../app/settings.tsx",import.meta.url),"utf8");
 const screen=readFileSync(new URL("../app/account/admin.tsx",import.meta.url),"utf8");
 assert.match(settings,/<AdminDiscoveryEntry\s*\/>/);
 assert.match(source,/useStaffAccess\(true\)[\s\S]*?router.push\("\/account\/admin"\)/);
 assert.match(screen,/<AdminDiscoveryWorkspace\/>/);
 assert.equal(await run(fixture({adminRole:"moderator"}).ctx,true),null);
 assert.deepEqual(await run(fixture().ctx,true),{uid:"owner",owner:false,admin:true});
 assert.match(source,/const current=uid&&checked\?\.uid===uid\?checked:null/);
});

test("administration opens the real controls first; diagnostics are optional",()=>{
 assert.ok(source.indexOf('controlGroups.map(group')<source.indexOf('testID="admin-diagnostics-disclosure"'));
 assert.match(source,/diagnosticOwner===staff.uid\?<AdminSafetyCenter key=\{staff.uid\} showAccessState\/>:null/);
 assert.match(source,/if\(!staff\)return[\s\S]*?testID="native-admin-tools"/);
 assert.match(source,/staff.owner\?<Button secondary onPress=\{\(\)=>router.push\("\/account\/owner-hq"\)\}/);
 assert.doesNotMatch(source,/Linking\.openURL|injectJavaScript|injectedJavaScript|sharedCookiesEnabled/);
 assert.match(source,/setOpening\(false\);setError\(""\);setDiagnosticOwner\(null\)/);
});

const toolsCode=ts.transpileModule(source.slice(source.indexOf("const controlGroups"),source.indexOf("async function verifyStaff")),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const {controlGroups,canOpenTool}=new Function(toolsCode+";return {controlGroups,canOpenTool};")();
const controls=controlGroups.flatMap(group=>group.tools);
const administrator={uid:"owner",owner:false,admin:true},moderator={uid:"owner",owner:false,admin:false},owner={...administrator,owner:true};
test("native menu exposes existing exact management paths by role",()=>{
 const paths=controls.map(([,path])=>path);
 assert.equal(new Set(paths).size,paths.length);
 for(const expected of ["/admin/users","/admin/users?account_type=manager","/admin/verification","/admin/directory","/admin/directory/manage?kind=teams","/admin/directory/manage?kind=leagues","/admin/team-logos","/admin/league-logos","/admin/hoopgroups","/admin/reviews","/admin/support","/admin/privacy-requests","/admin/analytics","/owner-hq"])assert.ok(paths.includes(expected),expected);
 for(const [,path,role] of controls){
  assert.equal(canOpenTool(owner,path),true,path);
  assert.equal(canOpenTool(administrator,path),role!=="owner",path);
  assert.equal(canOpenTool(moderator,path),role==="staff",path);
 }
 for(const path of ["https://other.example","/admin/users?returnTo=https://other.example","//other.example","/admin/unknown"])assert.equal(canOpenTool(owner,path),false);
});
test("staff verification distinguishes moderators and admin-only requests",async()=>{
 assert.deepEqual(await run(fixture({adminRole:"moderator"}).ctx),{uid:"owner",owner:false,admin:false});
 assert.equal(await run(fixture({adminRole:"user"}).ctx),null);
 assert.equal(await run(fixture({adminRole:"moderator"}).ctx,true),null);
});

const openGate=source.slice(source.indexOf("  async function openControl"),source.indexOf("  if(checking)"));
const openCode=ts.transpileModule(openGate,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const launch=new Function("ctx","path","with(ctx){"+openCode+";return openControl(path);}");
function controlFixture({uid="owner",staff=owner,fresh=owner,changed=false,guardDenied=false,busy=false}={}){
 const opened=[],checks=[],errors=[],active={current:busy?new AbortController():null};
 return {opened,checks,errors,active,ctx:{uid,staff,active,canOpenTool,origin:"https://hoopcheck.online",
  AbortController,setTimeout,clearTimeout,setOpening(){},setError:e=>errors.push(e),
  async verifyStaff(who,signal){checks.push(who);if(changed){active.current?.abort();active.current=null;}return fresh;},
  guardNativeExternalAction:run=>guardDenied?Promise.reject(Error("Review capability held")):run(),
  WebBrowser:{openBrowserAsync:async(url)=>{opened.push(url);}}
 }};
}
test("control opens canonical protected page inside app with no credentials",async()=>{
 const f=controlFixture();await launch(f.ctx,"/admin/users?account_type=manager");
 assert.deepEqual(f.checks,["owner"]);assert.deepEqual(f.opened,["https://hoopcheck.online/admin/users?account_type=manager"]);
 assert.equal(f.active.current,null);
 assert.match(openGate,/guardNativeExternalAction\(\(\)=>WebBrowser.openBrowserAsync\(origin\+path\)\)/);
});
test("control rejects role drift, account switch, invalid path, duplicate press and isolated runtime",async()=>{
 for(const options of [{staff:null},{uid:"other"},{staff:moderator},{fresh:moderator},{fresh:null},{fresh:{...owner,uid:"other"}},{changed:true},{guardDenied:true},{busy:true}]){
  const f=controlFixture(options);await launch(f.ctx,"/admin/users");assert.deepEqual(f.opened,[],JSON.stringify(options));
 }
 for(const path of ["https://other.example","/admin/users?unreviewed=1","/admin/unknown"]){
  const f=controlFixture();await launch(f.ctx,path);assert.deepEqual(f.opened,[]);assert.deepEqual(f.checks,[]);
 }
 const f=controlFixture({fresh:administrator});await launch(f.ctx,"/owner-hq");assert.deepEqual(f.opened,[]);
});
