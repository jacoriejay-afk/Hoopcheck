import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import ts from "typescript";
const source=readFileSync(new URL("../lib/owner/directory-quality.ts",import.meta.url),"utf8");
const code=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText;
const {deriveDirectoryQuality,reviewRosterCoverage,deriveWomensCatalogParity}=await import("data:text/javascript;base64,"+Buffer.from(code).toString("base64"));
const common={country:"Example",logo_url:"/example.png"};
const league=(id,side)=>({...common,id,name:id,basketball_type:side,season:"2026-27"});
const team=(id,side,league_id=null)=>({...common,id,name:id,basketball_type:side,league_id});
const edge=(team_id,league_id,season="2026-27")=>({team_id,league_id,season});
test("missing, duplicate, invalid and opposite-side membership rows cannot inflate coverage",()=>{
 const leagues=[league("men","mens"),league("women","womens"),league("unknown","other")];
 const teams=[team("a","mens"),team("b","womens"),team("c","other","unknown"),team("d",null)];
 const q=deriveDirectoryQuality(leagues,teams,[edge("a","men"),edge("a","men"),edge("missing","men"),edge("a","missing"),edge("b","men"),edge("c","unknown"),edge("d","men"),edge("b","women","2025-26")]);
 assert.equal(q.unavailableMemberships,2);
 assert.equal(q.duplicateMembershipRows,1);
 assert.equal(q.invalidSideMemberships,2);
 assert.equal(q.wrongSideMemberships,1);
 assert.equal(q.invalidTeamSides,2);
 assert.equal(q.invalidLeagueSides,1);
 assert.equal(q.coverage.find(x=>x.id==="men").actual,1);
 assert.equal(q.coverage.find(x=>x.id==="women").actual,0);
 assert.equal(q.coverage.find(x=>x.id==="unknown").actual,0);
 assert.equal(q.unlinkedWithCurrentMembership,1);
});
test("different seasons are not duplicates and a clean current membership counts once",()=>{
 const q=deriveDirectoryQuality([league("men","mens")],[team("a","mens","men")],[edge("a","men"),edge("a","men","2025-26")]);
 for(const key of ["unavailableMemberships","duplicateMembershipRows","invalidSideMemberships","wrongSideMemberships","invalidTeamSides","invalidLeagueSides"])assert.equal(q[key],0);
 assert.equal(q.coverage[0].actual,1);
});
test("strict offline audit includes each new integrity signal",()=>{
 const audit=readFileSync(new URL("./audit-directory-quality.mjs",import.meta.url),"utf8");
 for(const key of ["unavailableMemberships","duplicateMembershipRows","invalidSideMemberships","invalidTeamSides","invalidLeagueSides"])assert.ok(audit.includes("quality."+key+"||"));
});

test("a missing competition season cannot make past or undated memberships current",()=>{
  for(const season of [null,""," "]){
    const competition={...league("men","mens"),season};
    const quality=deriveDirectoryQuality([competition],[team("a","mens")],[
      edge("a","men","2025-26"), edge("a","men",season)
    ]);
    assert.deepEqual(quality.coverage[0].clubIds,[]);
    assert.equal(quality.unlinkedWithCurrentMembership,0);
  }
});

test("reviewed roster coverage flags shared canonical identities in both directions",()=>{
 const club=(id,name,country="Example")=>({...team(id,"mens","men"),name,country});
 const expected=[{name:"First",country:"Example",aliases:["Shared"]},{name:"Second",country:"Example",aliases:["Shared"]}];
 assert.deepEqual(reviewRosterCoverage([club("1","Shared"),club("2","Unrelated")],expected),{missing:[],ambiguous:["First","Second"],unexpected:["Unrelated"]});
 assert.deepEqual(reviewRosterCoverage([club("1","First"),club("2","Second")],expected),{missing:[],ambiguous:[],unexpected:[]});
 assert.deepEqual(reviewRosterCoverage([club("1","First"),club("2","First"),club("3","Second")],expected),{missing:[],ambiguous:["First"],unexpected:[]});
 assert.deepEqual(reviewRosterCoverage([club("1","First",""),club("2","Second","Other")],expected),{missing:["First","Second"],ambiguous:[],unexpected:["First","Second"]});
 assert.deepEqual(reviewRosterCoverage([club("1","---")],[{name:"...",country:"Example"}]),{missing:["..."],ambiguous:[],unexpected:["---"]});
 const integrated=deriveDirectoryQuality([{...league("az","mens"),name:"Azerbaijan Basketball League",country:"Azerbaijan"}],[{...club("1","Sumqayit BK","Azerbaijan"),league_id:"az"},{...club("2","Sumgait","Azerbaijan"),league_id:"az"}],[]);
 assert.ok(integrated.coverage[0].ambiguous.includes("Sumqayit BK"));
});

test("primary links are not evidence of current-season membership",()=>{
 const q=deriveDirectoryQuality([league("men","mens")],[team("a","mens","men"),team("b","mens","men")],[edge("a","men","2025-26"),edge("b","men")]);
 assert.deepEqual(q.coverage[0].primaryOnlyClubIds,["a"]);
 assert.deepEqual(q.coverage[0].exactSeasonClubIds,["b"]);
 assert.equal(q.primaryOnlyAffiliations,1);
 assert.match(readFileSync(new URL("./audit-directory-quality.mjs",import.meta.url),"utf8"),/quality.primaryOnlyAffiliations\|\|/);
});
test("women's mirror review surfaces shared-ID conflicts and rejects empty-country league matches",()=>{
 const q=deriveWomensCatalogParity([{...league("w","womens"),country:null}],[team("a","womens")],[{id:"legacy",name:"w",country:null}],[{id:"a",name:"Different",country:"Other",league_id:null}]);
 assert.equal(q.sharedIds,1);
 assert.equal(q.conflictingSharedIdentities.length,1);
 assert.deepEqual(q.legacyLeagueCandidates[0].candidateIds,[]);
});
