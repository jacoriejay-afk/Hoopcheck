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

test("native roster requests require the scoped transport and validate the receipt against the selected club",async()=>{
 const operation={action:"roster_create",clubId:owner,directory:"women",title:"Guard opening",season:"",description:""};
 const row={id:owner,clubId:owner,directory:"women",title:"Guard opening",season:null,description:null,status:"open",createdAt:"2026-12-10T00:00:00Z",expiresAt:null};
 const call=(op,data)=>requestStaff({enabled:true,scoped:true,ownerId:owner,operation:op,getSession:async()=>({userId:owner,token:"fixture"}),rpc:async()=>({data,error:null})});
 assert.equal(validStaffRequest(operation,false),false);
 assert.deepEqual(await call(operation,row),row);
 await assert.rejects(call(operation,{...row,directory:"men"}));
 await assert.rejects(call(operation,{...row,title:"Different opening"}));
 const list={action:"roster_list",clubId:owner,directory:"women"};
 assert.deepEqual(await call(list,[row]),[row]);
 await assert.rejects(call(list,[row,row]));
 const close={action:"roster_close",clubId:owner,directory:"women",openingId:owner};
 const receipt={clubId:owner,directory:"women",id:owner,status:"closed"};
 assert.deepEqual(await call(close,receipt),receipt);
 await assert.rejects(call(close,{...receipt,id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"}));
});

test("official reply accepts only a pending receipt for the same review and directory",async()=>{
 const operation={action:"reply_submit",clubId:owner,directory:"women",reviewId:owner,body:"Thank you."};
 const receipt={id:owner,clubId:owner,directory:"women",reviewId:owner,state:"pending"};
 const run=data=>requestStaff({enabled:true,scoped:true,ownerId:owner,operation,getSession:async()=>({userId:owner,token:"fixture"}),rpc:async()=>({data,error:null})});
 assert.equal(validStaffRequest(operation,false),false);
 assert.deepEqual(await run(receipt),receipt);
 await assert.rejects(run({...receipt,state:"published"}));
 await assert.rejects(run({...receipt,directory:"men"}));
});

import {rosterExpiryFromDate} from "../../../lib/team-hq/staff-client.mjs";
test("expiry uses exact UTC date and scoped receipt, not locale or a different opening",async()=>{
 assert.equal(rosterExpiryFromDate("2028-02-29"),"2028-02-29T23:59:59.999Z");
 for(const bad of ["2027-02-29","2027-13-01","2027-2-01","2027-01-01Z","0000-01-01",""])assert.equal(rosterExpiryFromDate(bad),null);
 const operation={action:"roster_set_expiry",directory:"women",clubId:owner,openingId:owner,expiresAt:"2027-01-01T23:59:59.999Z"};
 const receipt={id:owner,directory:"women",clubId:owner,status:"open",expiresAt:"2027-01-01T23:59:59.999+00:00"};
 const run=data=>requestStaff({enabled:true,scoped:true,ownerId:owner,operation,getSession:async()=>({userId:owner,token:"fixture"}),rpc:async()=>({data,error:null})});
 assert.equal(validStaffRequest(operation,false),false);
 assert.equal(validStaffRequest(operation,true),true);
 assert.equal(validStaffRequest({...operation,expiresAt:"infinity"},true),false);
 assert.deepEqual(await run(receipt),receipt);
 for(const bad of [{...receipt,directory:"men"},{...receipt,id:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"},{...receipt,status:"closed"},{...receipt,expiresAt:"2027-01-02T23:59:59.999Z"},{...receipt,expiresAt:null}])await assert.rejects(run(bad));
});
