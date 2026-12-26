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
 assert.deepEqual(await run(fixture().ctx),{uid:"owner",owner:false});
 assert.deepEqual(await run(fixture({owner:true}).ctx),{uid:"owner",owner:true});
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
 assert.deepEqual(await run(fixture().ctx,true),{uid:"owner",owner:false});
 assert.match(source,/const current=uid&&checked\?\.uid===uid\?checked:null/);
});

test("native staff tools come first and remain available while web-only links are collapsed",()=>{
 const safety=readFileSync(new URL("../components/AdminSafetyCenter.tsx",import.meta.url),"utf8");
 assert.ok(source.indexOf('testID="native-admin-tools"')<source.indexOf('testID="admin-website-disclosure"'));
 assert.match(source,/<AdminSafetyCenter key=\{staff.uid\} showAccessState\/>/);
 assert.match(safety,/if\(!verified&&showAccessState&&!accessFailed\)return <Text accessibilityRole="progressbar"/);
 assert.match(source,/const \[websiteOwner,setWebsiteOwner\]=useState<string\|null>\(null\)/);
 assert.match(source,/const showWebsite=Boolean\(staff&&uid===staff.uid&&websiteOwner===staff.uid\)/);
 assert.match(source,/setOpening\(false\);setError\(""\);setWebsiteOwner\(null\);[\s\S]*?\},\[uid,staff\?\.uid\]\)/);
 assert.match(source,/if\(!staff\)return[\s\S]*?testID="native-admin-tools"/);
 assert.match(source,/\{showWebsite\?<View testID="admin-website-tools"/);
 assert.doesNotMatch(source,/Open web Admin Control Center|openWebsite\("\/admin"\)|"\/admin\/safety-center"/);
});

test("only explicit website-only buttons use fixed paths after a fresh native check without auth handoff",()=>{
 const links=source.slice(source.indexOf("const staffLinks"),source.indexOf("type ToolPath"));
 assert.deepEqual([...links.matchAll(/"\/admin\/[a-z-]+"/g)].map(x=>x[0]),['"/admin/support"','"/admin/directory"','"/admin/reviews"','"/admin/hoopgroups"','"/admin/claims"']);
 assert.match(source,/const origin="https:\/\/hoopcheck\.online"/);
 assert.match(source,/if\(!staff\|\|!uid\|\|uid!==staff.uid\|\|!showWebsite\|\|active.current\)return/);
 assert.match(source,/if\(!staffLinks.some/);
 assert.match(source,/const fresh=await verifyStaff\(uid,controller.signal\)[\s\S]*?await guardNativeExternalAction\(\(\)=>Linking.openURL\(origin\+path\)\)/);
 assert.match(source,/\{title\} \(website\)<\/Button>/);
 assert.match(source,/staff.owner\?<Button secondary onPress=\{\(\)=>router.push\("\/account\/owner-hq"\)\}/);
});

const openGate=source.slice(source.indexOf("  async function openWebsite"),source.indexOf("  if(checking)"));
const openCode=ts.transpileModule(openGate,{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const pathsCode=ts.transpileModule(source.slice(source.indexOf("const staffLinks"),source.indexOf("type ToolPath")),{compilerOptions:{target:ts.ScriptTarget.ES2022}}).outputText;
const paths=new Function(pathsCode+";return staffLinks;")();
const launch=new Function("ctx","path","with(ctx){"+openCode+";return openWebsite(path);}");
function websiteFixture({uid="owner",staff={uid:"owner"},showWebsite=true,verified=true,switchDuringCheck=false}={}){
 const opened=[],checks=[],errors=[],active={current:null};
 return {opened,checks,errors,active,ctx:{uid,staff,showWebsite,active,staffLinks:paths,origin:"https://hoopcheck.online",
  AbortController,setTimeout,clearTimeout,setOpening(){},setError:e=>errors.push(e),
  async verifyStaff(who,signal){checks.push(who);if(switchDuringCheck){active.current?.abort();active.current=null;assert.equal(signal.aborted,true);}return verified?{uid:who,owner:false}:null;},
  guardNativeExternalAction:run=>run(),Linking:{openURL:async(url)=>{opened.push(url);}}
 }};
}
test("web launch handler cannot open Safari from collapsed, unauthorized, foreign or invalid controls",async()=>{
 for(const options of [{showWebsite:false},{staff:null},{uid:"another-user"},{verified:false},{switchDuringCheck:true}]){
  const f=websiteFixture(options);await launch(f.ctx,"/admin/reviews");assert.deepEqual(f.opened,[]);
  if(options.showWebsite===false||options.staff===null||options.uid==="another-user")assert.deepEqual(f.checks,[]);
 }
 const f=websiteFixture();for(const path of ["/admin","/admin/safety-center","https://other.example","/admin/users"])await launch(f.ctx,path);
 assert.deepEqual(f.opened,[]);assert.deepEqual(f.checks,[]);
});
test("explicit website action opens only the canonical allowlisted HTTPS route after fresh verification",async()=>{
 const f=websiteFixture();await launch(f.ctx,"/admin/reviews");assert.deepEqual(f.checks,["owner"]);assert.deepEqual(f.opened,["https://hoopcheck.online/admin/reviews"]);assert.equal(f.active.current,null);
});
