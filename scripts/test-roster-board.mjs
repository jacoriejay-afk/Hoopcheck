import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const js=ts.transpileModule(read("lib/roster-board.ts"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {parseRosterSpot,parseRosterPage,rosterDraft,canManageRoster,rosterFields}=await import("data:text/javascript;base64,"+Buffer.from(js).toString("base64"));
const id=n=>"11111111-1111-4111-8111-"+String(n).padStart(12,"0");
const row={id:id(1),team_id:id(2),title:"Guard opening",description:null,season:null,status:"open",expires_at:null,created_at:"2026-11-01T00:00:00Z"};
test("only current scoped listings with safe fields and matching status are returned",()=>{
 assert.deepEqual(parseRosterSpot({...row,created_by:id(3)},id(2),"open"),row);
 for(const changed of [{team_id:id(3)},{id:"invalid"},{status:"closed"},{expires_at:"2000-01-01"},{expires_at:"bad"},{description:2},{title:"x"},{created_at:"bad"}])assert.equal(parseRosterSpot({...row,...changed},id(2),"open"),null);
 assert.deepEqual(parseRosterSpot({...row,status:"closed"},id(2),"closed"),{...row,status:"closed"});
 assert.ok(!rosterFields.includes("created_by"));
});
test("draft and claimed-team role checks preserve authorization boundaries",()=>{
 assert.deepEqual(rosterDraft(" Guard "," "," details "),{title:"Guard",season:null,description:"details"});
 assert.equal(rosterDraft("x","",""),null);assert.equal(rosterDraft("Guard","x".repeat(81),""),null);
 for(const role of ["manager","coach","club_admin"])assert.equal(canManageRoster(role,true,"normal",true),true);
 for(const role of ["fan","player","agent","team_manager"])assert.equal(canManageRoster(role,true,"normal",true),false);
 assert.equal(canManageRoster("manager",true,"blocked",true),false);assert.equal(canManageRoster("manager",false,"normal",true),false);assert.equal(canManageRoster("manager",true,"normal",false),false);
});
test("web mutations bind fresh verified session and exact team; no raw creator read or delete",()=>{
 const s=read("components/TeamRosterSpots.tsx");
 for(const fragment of ['getUser(s.access_token)','await stillCurrent(scope)','await approvedClaim(scope,teamId,c.signal)','.eq("id",spot.id).eq("team_id",teamId).eq("status","open")','.select(rosterFields).maybeSingle()','confirmed.id!==spot.id','onAuthStateChange','generation.current++'])assert.ok(s.includes(fragment),fragment);
 assert.ok(!s.includes(".delete("));assert.ok(!s.includes("SERVICE_ROLE"));
});

test("roster page fails closed on partial, duplicate, oversized or malformed results",()=>{
 const now=Date.parse("2026-12-04T00:00:00Z");
 assert.deepEqual(parseRosterPage([],id(2),now),[]);
 assert.deepEqual(parseRosterPage([row,{...row,id:id(4)}],id(2),now),[row,{...row,id:id(4)}]);
 for(const invalid of [null,{},[row,row],[row,{...row,id:id(4),team_id:id(5)}],[{...row,expires_at:"2026-12-03T00:00:00Z"}],Array.from({length:21},(_,i)=>({...row,id:id(i+10)}))])assert.equal(parseRosterPage(invalid,id(2),now),null);
 assert.equal(parseRosterPage([],"bad",now),null);
 assert.equal(parseRosterPage([],id(2),NaN),null);
 const source=read("components/TeamRosterSpots.tsx");
 assert.ok(source.includes('if(parsed===null)throw Error("Roster response could not be verified")'));
});
