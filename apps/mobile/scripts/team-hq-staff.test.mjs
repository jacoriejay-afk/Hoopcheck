import {test} from "node:test";import assert from "node:assert/strict";import {readFileSync} from "node:fs";import {requestStaff,validStaffRequest} from "../../../lib/team-hq/staff-client.mjs";
const owner="11111111-1111-4111-8111-111111111111",operation={action:"list_clubs"};
test("native staff transport stays held with flag false",async()=>{let reads=0;await assert.rejects(requestStaff({enabled:false,ownerId:owner,operation,getSession:async()=>{reads++;return null;},rpc:async()=>{throw Error("unexpected");}}));assert.equal(reads,0);});
test("shared transport rejects wrong directory or supplied actor",()=>{assert.equal(validStaffRequest({action:"list_staff",directory:"women",clubId:owner}),false);assert.equal(validStaffRequest({action:"list_clubs",actorId:owner}),false);});
test("native staff route requires verified account and shared RPC",()=>{const s=readFileSync(new URL("../app/account/team-hq-staff.tsx",import.meta.url),"utf8");assert.match(s,/EXPO_PUBLIC_TEAM_HQ_STAFF_ACCEPTED==="true"/);assert.match(s,/useNativeAccount\(\)/);assert.match(s,/rpc\("team_hq_staff_execute"/);assert.match(s,/setHeader\("Authorization"/);assert.doesNotMatch(s,/SUPABASE_SERVICE_ROLE_KEY|\.from\("team_hq_staff"\)/);});

import {validStaffResponse,staffClubKey} from "../../../lib/team-hq/staff-client.mjs";
test("scoped staff transport keeps equal IDs separate without expanding legacy permissions",async()=>{
 const men={clubId:owner,directory:"men"},women={clubId:owner,directory:"women"};
 assert.notEqual(staffClubKey(men),staffClubKey(women));
 assert.equal(validStaffRequest({action:"list_staff",...women}),false);
 assert.equal(validStaffRequest({action:"list_staff",...women},true),true);
 assert.equal(validStaffResponse("list_clubs",[men,women]),false);
 assert.equal(validStaffResponse("list_clubs",[men,women],true),true);
 assert.equal(validStaffResponse("list_clubs",[women,women],true),false);
 const session={userId:owner,token:"test-token"};
 let count=0;
 const result=await requestStaff({enabled:true,scoped:true,ownerId:owner,operation,getSession:async()=>session,rpc:async()=>{count++;return {data:[men,women],error:null};}});
 assert.deepEqual(result,[men,women]);assert.equal(count,1);
});
test("native scoped staff dispatcher has a separate default-off gate and composite selection",()=>{
 const s=readFileSync(new URL("../app/account/team-hq-staff.tsx",import.meta.url),"utf8");
 assert.match(s,/SCOPED=ENABLED&&process.env.EXPO_PUBLIC_TEAM_HQ_SCOPED_STAFF_ACCEPTED==="true"/);
 assert.match(s,/SCOPED\?supabase.rpc\("team_hq_scoped_staff_execute"/);
 assert.match(s,/staffClubKey\(operation\)!==selected.current/);
 assert.match(s,/key=\{staffClubKey\(x\)\}/);
});
