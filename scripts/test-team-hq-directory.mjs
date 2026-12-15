import {readFileSync} from "node:fs";import {test} from "node:test";import assert from "node:assert/strict";import {claimDirectory,claimKey,claimProfilePath,mayApproveClaim,mayUseClaimedLogoEditor} from "../lib/team-hq/claim-directory.mjs";
const id="11111111-1111-4111-8111-111111111111";
test("same UUID across both directories resolves to separate targets",()=>{assert.notEqual(claimKey("team",id,"men",true),claimKey("team",id,"women",true));assert.equal(claimProfilePath("team",id,"women",true),"/womens/"+id);assert.equal(claimProfilePath("team",id,"men",true),"/teams/"+id);});
test("legacy compatibility never presents women's claim form",()=>{assert.equal(claimDirectory("team","women",false),undefined);assert.equal(claimDirectory("team",undefined,false),null);assert.equal(claimKey("team",id,undefined,false),"men:"+id);});
test("unknown directory cannot silently alias a men's claim",()=>{assert.equal(claimKey("team",id,null,true),null);assert.equal(claimDirectory("team","other",true),undefined);assert.equal(claimKey("coach",id,"men",true),null);});
test("women's approval mirrors men's once scoped intake is accepted",()=>{assert.equal(claimDirectory("team","women",true),"women");assert.equal(mayApproveClaim({entity_type:"team",entity_id:id,team_directory:"women",status:"pending"},true),true);assert.equal(mayApproveClaim({entity_type:"team",entity_id:id,team_directory:"women",status:"pending"},false),false);assert.equal(mayApproveClaim({entity_type:"team",entity_id:id,team_directory:"women",status:"approved"},true),false);assert.equal(mayApproveClaim({entity_type:"team",entity_id:id,team_directory:"men",status:"pending"},true),true);assert.equal(mayApproveClaim({entity_type:"team",entity_id:id,team_directory:"men",status:"approved"},true),false);});

test("logo editor mounts for both team tables and rejects anything else",()=>{assert.equal(mayUseClaimedLogoEditor("womens_teams"),true);assert.equal(mayUseClaimedLogoEditor("teams"),true);for(const invalid of [null,undefined,"women","other"])assert.equal(mayUseClaimedLogoEditor(invalid),false);});

test("women's logo editor does not mount or query legacy claim status before scoped acceptance",()=>{
 const source=readFileSync(new URL("../components/ClaimedTeamLogoEditor.tsx",import.meta.url),"utf8");
 assert.match(source,/if \(!mayUseClaimedLogoEditor\(teamTable\) \|\| \(teamTable === "womens_teams" && !SCOPED\)\) return null;\s*return <ClaimedLogoContent/);
 assert.match(source,/const SCOPED=process\.env\.NEXT_PUBLIC_TEAM_HQ_DIRECTORY_ACCEPTED==="true"/);
});
