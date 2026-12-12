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

import {requestStaffConfirmed} from "../../../lib/team-hq/staff-client.mjs";
test("staff and roster actions require persisted same-directory readback without replay",async()=>{
 const target="22222222-2222-4222-8222-222222222222",scope={clubId:owner,directory:"women"},session={userId:owner,token:"fixture"};
 const opening={...scope,id:target,title:"Guard opening",season:null,description:null,status:"open",createdAt:"2026-12-10T00:00:00Z",expiresAt:null};
 const invite={action:"invite",...scope,email:"STAFF@example.org"};
 const invitation={invitationId:target,email:"staff@example.org",expiresAt:"2026-12-20T00:00:00Z"};
 const cases=[
  [{action:"roster_create",...scope,title:"Guard opening",season:"",description:""},opening,[opening],"roster_list"],
  [{action:"roster_close",...scope,openingId:target},{...scope,id:target,status:"closed"},[{...opening,status:"closed"}],"roster_list"],
  [{action:"roster_set_expiry",...scope,openingId:target,expiresAt:"2027-01-01T23:59:59.999Z"},{...scope,id:target,status:"open",expiresAt:"2027-01-01T23:59:59.999+00:00"},[{...opening,expiresAt:"2027-01-01T23:59:59.999Z"}],"roster_list"],
  [invite,{invitationId:target},{staff:[],invitations:[invitation]},"list_staff"],
  [{action:"revoke",...scope,userId:target},true,{staff:[],invitations:[]},"list_staff"],
  [{action:"accept",invitationId:target},scope,[scope],"roster_clubs"]
 ];
 for(const [operation,receipt,readback,readAction] of cases){
  const calls=[];const run=data=>requestStaffConfirmed({enabled:true,scoped:true,ownerId:owner,operation,getSession:async()=>session,rpc:async(op,token)=>{assert.equal(token,session.token);calls.push(op);return {data:op.action===operation.action?receipt:data,error:null};}});
  assert.deepEqual(await run(readback),{receipt,readback});
  assert.deepEqual(calls.map(x=>x.action),[operation.action,readAction]);
  if(operation.action!=="revoke"){calls.length=0;await assert.rejects(run(Array.isArray(readback)?[]:{staff:[],invitations:[]}));assert.equal(calls.filter(x=>x.action===operation.action).length,1);}
 }
 const revoke={action:"revoke",...scope,userId:target};
 const run=staff=>requestStaffConfirmed({enabled:true,scoped:true,ownerId:owner,operation:revoke,getSession:async()=>session,rpc:async(op)=>({data:op.action==="revoke"?true:{staff,invitations:[]},error:null})});
 await assert.rejects(run([{userId:target,acceptedAt:"2026-12-10T00:00:00Z"}]));
 await assert.rejects(run(Array.from({length:100},(_,i)=>({userId:"00000000-0000-4000-8000-"+String(i).padStart(12,"0"),acceptedAt:"2026-12-10T00:00:00Z"}))));
});
test("staff readback cannot switch bearers after a successful write",async()=>{
 let reads=0,writes=0;
 await assert.rejects(requestStaffConfirmed({enabled:true,scoped:true,ownerId:owner,operation:{action:"revoke",clubId:owner,directory:"women",userId:"22222222-2222-4222-8222-222222222222"},getSession:async()=>({userId:owner,token:++reads<=2?"fixture":"new-token"}),rpc:async()=>{writes++;return {data:true,error:null};}}));
 assert.equal(writes,1);
});

test("accepted delegated club access selects the exact confirmed directory without owner administration",async()=>{
 const {acceptedStaffClubAccess}=await import("../../../lib/team-hq/staff-client.mjs");
 const men={clubId:owner,directory:"men"},women={clubId:owner,directory:"women"};
 assert.deepEqual(acceptedStaffClubAccess(women,[men,women]),{clubs:[men,women],selected:staffClubKey(women),rosterOnly:true});
 for(const rows of [[],[men],[women,women],[{...women,owner:true}],null])assert.throws(()=>acceptedStaffClubAccess(women,rows));
 assert.throws(()=>acceptedStaffClubAccess({...women,owner:true},[women]));
 for(const path of ["../app/account/team-hq-staff.tsx","../../../app/team-dashboard/staff/page.tsx"]){const source=readFileSync(new URL(path,import.meta.url),"utf8");assert.match(source,/setRosterOnly\(access\.rosterOnly\);setClubs\(access\.clubs\);selected\.current=access\.selected;setClub\(access\.selected\)/);assert.match(source,/Delegated club access/);}
});
test("ambiguous staff and invitation receipts are rejected before rendering",()=>{
 const staff={userId:owner,acceptedAt:"2026-12-12T00:00:00Z"},invite={invitationId:owner,email:"fixture@example.org",expiresAt:"2027-01-01T00:00:00Z"};
 assert.equal(validStaffResponse("list_staff",{staff:[staff],invitations:[invite]},true),true);
 assert.equal(validStaffResponse("list_staff",{staff:[staff,{...staff,userId:owner.toUpperCase()}],invitations:[]},true),false);
 assert.equal(validStaffResponse("list_staff",{staff:[],invitations:[invite,invite]},true),false);
});
