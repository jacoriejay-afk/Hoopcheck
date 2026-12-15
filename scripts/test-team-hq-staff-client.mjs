import {test} from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";import {validStaffRequest,validStaffResponse,requestStaff} from "../lib/team-hq-staff-client.mjs";
const id="11111111-1111-4111-8111-111111111111",other="22222222-2222-4222-8222-222222222222";const operation={action:"list_staff",clubId:id,directory:"men"};const session={userId:id,token:"token"};
test("strict directory and actor boundaries",()=>{assert.equal(validStaffRequest(operation),true);for(const x of [{...operation,directory:"women"},{...operation,actorId:other},{...operation,clubId:"x"},{action:"accept",invitationId:id,userId:other}])assert.equal(validStaffRequest(x),false);});
test("response rejects private extra fields and oversized lists",()=>{assert.equal(validStaffResponse("list_staff",{staff:[],invitations:[]}),true);assert.equal(validStaffResponse("list_staff",{staff:[],invitations:[],private:"secret"}),false);assert.equal(validStaffResponse("list_clubs",Array(101).fill({clubId:id,directory:"men"})),false);});
test("gate closed means no RPC",async()=>{let calls=0;await assert.rejects(requestStaff({enabled:false,ownerId:id,getSession:async()=>session,rpc:async()=>{calls++;},operation}));assert.equal(calls,0);});
test("valid scoped call binds exact session token",async()=>{const data={staff:[],invitations:[]};assert.deepEqual(await requestStaff({enabled:true,ownerId:id,getSession:async()=>session,rpc:async(op,token)=>{assert.deepEqual(op,operation);assert.equal(token,session.token);return {data,error:null};},operation}),data);});
test("changed account or token discards response without retry",async()=>{for(const next of [{userId:other,token:"token"},{userId:id,token:"rotated"}]){let reads=0,calls=0;await assert.rejects(requestStaff({enabled:true,ownerId:id,getSession:async()=>reads++===0?session:next,rpc:async()=>{calls++;return {data:{staff:[],invitations:[]},error:null};},operation}));assert.equal(calls,1);}});
test("aborted request never reaches RPC",async()=>{const c=new AbortController();c.abort();let calls=0;await assert.rejects(requestStaff({enabled:true,ownerId:id,getSession:async()=>session,rpc:async()=>{calls++;},operation,signal:c.signal}));assert.equal(calls,0);});
test("UI has independent default-off gate and only caller-bound staff dispatcher",()=>{const page=readFileSync("app/team-dashboard/staff/page.tsx","utf8");assert.match(page,/NEXT_PUBLIC_TEAM_HQ_STAFF_ACCEPTED==="true"/);assert.match(page,/rpc\("team_hq_staff_execute"/);assert.doesNotMatch(page,/SUPABASE_SERVICE_ROLE_KEY|\.from\("team_hq_staff"\)|rpc\("team_hq_create_invitation"/);});

import {teamFanfeedMode,mayPublishTeamFanfeedDirectory} from "../lib/team-hq/team-fanfeed-mode.mjs";
import {test as gateTest} from "node:test";
import gateAssert from "node:assert/strict";
import {readFileSync as readGateFile} from "node:fs";
gateTest("FanFeed cannot use the legacy writer under partial directory acceptance",()=>{gateAssert.equal(teamFanfeedMode("true","false"),"held");gateAssert.equal(teamFanfeedMode("false","true"),"held");gateAssert.equal(teamFanfeedMode("true",undefined),"held");gateAssert.equal(teamFanfeedMode(undefined,"true"),"held");gateAssert.equal(teamFanfeedMode(undefined,undefined),"legacy");gateAssert.equal(teamFanfeedMode("false","false"),"legacy");gateAssert.equal(teamFanfeedMode("true","true"),"scoped");});
gateTest("FanFeed holds partial activation before any privileged work",()=>{const route=readGateFile(new URL("../app/api/team-fanfeed/route.ts",import.meta.url),"utf8");gateAssert.match(route,/const STAFF_ACCEPTED=MODE==="scoped"/);gateAssert.ok(route.indexOf('if (MODE==="held")')>=0);gateAssert.ok(route.indexOf('if (MODE==="held")')<route.indexOf("db = adminClient()"));gateAssert.match(route,/rpc\("team_hq_can_manage",\{p_directory:directoryKey,p_club:teamId\}\)/);gateAssert.match(route,/team_hq_publish_moderated_update/);gateAssert.match(route,/team_hq_publish_moderated_update_scoped/);gateAssert.ok(route.indexOf("if (!mayPublishTeamFanfeedDirectory(MODE,directory,WOMENS_FANFEED_ACCEPTED))")<route.indexOf("const caller="));});

import {mayModerateLegacyFanGroup} from "../lib/team-hq/fan-group-moderation.mjs";
test("scoped activation never inherits a legacy club-admin mutation grant",()=>{
 const base={scoped:true,isPlatformAdmin:false,isPlatformModerator:false,hasPlatformAppointment:false};
 assert.equal(mayModerateLegacyFanGroup({...base,explicitType:"club_admin"}),false);
 assert.equal(mayModerateLegacyFanGroup({...base,explicitType:"staff"}),false);
 assert.equal(mayModerateLegacyFanGroup({...base,explicitType:"club_admin",scoped:false}),true);
 assert.equal(mayModerateLegacyFanGroup({...base,explicitType:"fan_co_moderator"}),true);
 assert.equal(mayModerateLegacyFanGroup({...base,explicitType:"platform"}),true);
 assert.equal(mayModerateLegacyFanGroup({...base,isPlatformAdmin:true}),true);
 assert.equal(mayModerateLegacyFanGroup({...base,isPlatformModerator:true,hasPlatformAppointment:true}),true);
 assert.equal(mayModerateLegacyFanGroup({...base,isPlatformModerator:true}),false);
});
test("co-moderator appointment cannot overwrite a concurrent protected grant",()=>{
 const route=readFileSync("app/api/fan-groups/route.ts","utf8");
 assert.match(route,/onConflict: "team_id,user_id", ignoreDuplicates: true/);
 assert.match(route,/appointment\?\.moderator_type !== "fan_co_moderator"/);
 assert.match(route,/SCOPED_HQ = process\.env\.NEXT_PUBLIC_TEAM_HQ_DIRECTORY_ACCEPTED === "true" \|\| process\.env\.TEAM_HQ_CAPABILITIES_ACCEPTED === "true"/);
 assert.match(route,/const isModerator = mayModerateLegacyFanGroup/);
});

import {staffClubKey} from "../lib/team-hq-staff-client.mjs";
test("web scoped staff mode does not alias same-ID directory selections",()=>{
 const men={clubId:id,directory:"men"},women={clubId:id,directory:"women"};
 assert.notEqual(staffClubKey(men),staffClubKey(women));
 assert.equal(validStaffRequest({...operation,directory:"women"},true),true);
 assert.equal(validStaffRequest({...operation,directory:"women"}),false);
 assert.equal(validStaffResponse("list_clubs",[men,women],true),true);
 assert.equal(validStaffResponse("list_clubs",[men,men],true),false);
 const page=readFileSync("app/team-dashboard/staff/page.tsx","utf8");
 assert.match(page,/SCOPED=ENABLED&&process.env.NEXT_PUBLIC_TEAM_HQ_SCOPED_STAFF_ACCEPTED==="true"/);
 assert.match(page,/SCOPED\?client.rpc\("team_hq_scoped_staff_execute"/);
 assert.match(page,/staffClubKey\(operation\)!==selected.current/);
});

gateTest("ID-only FanFeed writers cannot alias women's clubs; the directory-bound writer serves women only in scoped mode",()=>{
 for(const mode of ["legacy","scoped","held"]){
  for(const directory of ["other","",undefined,{}])gateAssert.equal(mayPublishTeamFanfeedDirectory(mode,directory),false);
  gateAssert.equal(mayPublishTeamFanfeedDirectory(mode,"women"),false);
  gateAssert.equal(mayPublishTeamFanfeedDirectory(mode,"women",true),mode==="scoped");
  gateAssert.equal(mayPublishTeamFanfeedDirectory(mode,"men"),mode!=="held");
  gateAssert.equal(mayPublishTeamFanfeedDirectory(mode,null),mode==="legacy");
 }
});


import ts from "typescript";
// Run the actual shared TypeScript modules under the production Node 20 test runner.
const compiledModules=new Map();
function loadAlertModule(relativePath){
 const url=new URL(relativePath,import.meta.url);
 if(compiledModules.has(url.href))return compiledModules.get(url.href);
 const source=readFileSync(url,"utf8");
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const exports={};
 const require=(name)=>{
  if(name==="../auth/mfa-core.ts")return loadAlertModule("../lib/auth/mfa-core.ts");
  throw Error("Unexpected alert fixture dependency: "+name);
 };
 new Function("require","exports",compiled)(require,exports);
 compiledModules.set(url.href,exports);
 return exports;
}
const {requestClubReviewAlert}=loadAlertModule("../lib/team-hq/review-alerts.ts");
function alertFixture({directory="men",active=true,initial=null,wrongReceipt=false}={}){
 let pref=initial, writes=0;
 const session={user:{id},access_token:"token"};
 const result=(data)=>({data,error:null});
 const query=(table)=>{
  const q={select:()=>q,eq:()=>q,limit:()=>q,setHeader:(k,v)=>{assert.equal(k,"Authorization");assert.equal(v,"Bearer token");return q;},abortSignal:()=>q,
    upsert:(row)=>{writes++;assert.equal(row.user_id,id);assert.equal(row.team_id,other);pref=row.new_review;return q;},
    single:async()=>result({user_id:id,team_id:wrongReceipt?id:other,new_review:pref}),
    maybeSingle:async()=>result(pref===null?null:{user_id:id,team_id:other,new_review:pref}),
    then:(resolve,reject)=>Promise.resolve(result(table==="rpc"?active:[{id,requester_id:id,entity_id:other,entity_type:"team",team_directory:directory,status:"approved"}])).then(resolve,reject)};
  return q;
 };
 return {client:{auth:{getSession:async()=>result({session}),getUser:async()=>result({user:{id}})},rpc:(name)=>{assert.equal(name,"confirm_active_account_session");return query("rpc");},from:query},writes:()=>writes};
}
test("club review alert preferences preserve default and confirm exact write readback",async()=>{
 const f=alertFixture(),signal=new AbortController().signal;
 assert.equal(await requestClubReviewAlert(f.client,id,other,undefined,signal),true);
 assert.equal(f.writes(),0);
 assert.equal(await requestClubReviewAlert(f.client,id,other,false,signal),false);
 assert.equal(await requestClubReviewAlert(f.client,id,other,undefined,signal),false);
 assert.equal(f.writes(),1);
});
test("club review alerts reject inactive sessions, same-ID wrong directory and invalid receipts",async()=>{
 const signal=new AbortController().signal;
 for(const f of [alertFixture({active:false}),alertFixture({directory:"women"})]){
  await assert.rejects(requestClubReviewAlert(f.client,id,other,true,signal));assert.equal(f.writes(),0);
 }
 const f=alertFixture({wrongReceipt:true});
 await assert.rejects(requestClubReviewAlert(f.client,id,other,true,signal));
 assert.equal(f.writes(),1);
});
