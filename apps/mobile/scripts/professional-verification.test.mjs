import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {professionalSubmission,readProfessionalDecision,verificationProofLink,verificationDocumentsBucket} from "../src/native/professionalVerification.ts";
const owner="12345678-1234-1234-1234-123456789abc", id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const team={id:"bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb",name:"Fixture",country:"Test",league_name:"Test",directory:"womens"};
const data={owner,id,team,link:"",note:"  private note  ",evidence:null,kind:"basketball_license"};
test("professional requests start pending and preserve exact men's and women's directory identities",()=>{
 const result=professionalSubmission(data);
 assert.equal(result.user_id,owner);assert.equal(result.status,"pending");
 assert.equal(result.id,id);assert.equal(result.team_id,null);assert.equal(result.womens_team_id,team.id);
 assert.equal(result.note,"private note");assert.equal(result.document_path,null);
 const men=professionalSubmission({...data,team:{...team,directory:"mens"}});
 assert.equal(men.team_id,team.id);assert.equal(men.womens_team_id,null);
 assert.throws(()=>professionalSubmission({...data,team:null}));
});
test("public evidence links and owner-relative documents exclude unsafe types",()=>{
 assert.equal(verificationProofLink(" https://league.example/roster "),"https://league.example/roster");
 for(const link of ["http://league.example","javascript:alert(1)","https://user:password@league.example","file:///tmp/private"])assert.throws(()=>verificationProofLink(link));
 const evidence={mime:"application/pdf",extension:"pdf",bytes:new ArrayBuffer(20)};
 assert.equal(verificationDocumentsBucket,"player-verification-documents");
 assert.equal(professionalSubmission({...data,team:null,evidence}).document_path,owner+"/"+id+".pdf");
 assert.throws(()=>professionalSubmission({...data,evidence,kind:"passport"}));
 assert.throws(()=>professionalSubmission({...data,evidence:{...evidence,extension:"exe"}}));
});
test("professional decision validates owner and exact saved receipt, never infers approval from upload",()=>{
 for(const status of ["pending","approved","rejected"])assert.equal(readProfessionalDecision({id,user_id:owner,status},owner,id),status);
 for(const row of [{id,user_id:"other",status:"approved"},{id:team.id,user_id:owner,status:"pending"},{id,user_id:owner,status:"verified"}])
   assert.throws(()=>readProfessionalDecision(row,owner,id));
});
test("mobile reuses private review under the caller's bearer and checks durable status",()=>{
 const screen=readFileSync(new URL("../components/NativeProfessionalVerification.tsx",import.meta.url),"utf8");
 assert.match(screen,/readStableMfaSession\(supabase,owner\)/);
 assert.match(screen,/role==="coach"[\s\S]*coach_verified===true[\s\S]*return;/);
 assert.match(screen,/\.select\("id,user_id,status"\)\.eq\("user_id",owner\)/);
 assert.match(screen,/\.upload\(path,evidence\.bytes,\{upsert:false,contentType:evidence\.mime\}\)/);
 assert.match(screen,/receipt\.current=exact.id;setUncertain\(true\)/);
 assert.match(screen,/rows\(\)\.eq\("id",exactId\)/);
 assert.match(screen,/if\(!result\.data&&exactId\)/);
 assert.match(screen,/claimCacheCopy\(asset.uri,Paths.cache.uri\)/);
 assert.doesNotMatch(screen,/service_role|moderate_player_verification|getPublicUrl|console\./);
});
