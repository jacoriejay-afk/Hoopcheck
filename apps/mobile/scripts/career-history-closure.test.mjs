import {readFileSync} from "node:fs";
import test from "node:test";
import assert from "node:assert/strict";
import {careerHistoryPage,confirmCareerClaim} from "../src/native/careerClaims.ts";
const id="aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const body={kind:"claim",id,source:"womens_teams",season:"2023-24"};
const ack={id:"receipt",kind:"claim",status:"pending"};
const row={id:ack.id,team_id:null,womens_team_id:id,season_start_year:2023,season_end_year:2024,verification_status:"pending"};
test("career history pages remain bounded and deterministic",()=>{
 assert.equal(careerHistoryPage(100).toString(),"offset=100");
 for(const value of [-1,1,10001,NaN])assert.throws(()=>careerHistoryPage(value));
});
test("career claim receipt must match exact season and directory, not only returned id",()=>{
 const check=r=>confirmCareerClaim(body,ack,{claims:[r],missingClubs:[],hasMore:false},2026);
 assert.equal(check(row),true);
 for(const r of [{...row,team_id:id,womens_team_id:null},{...row,season_start_year:2022},{...row,verification_status:"verified"}])assert.equal(check(r),false);
 assert.equal(confirmCareerClaim(body,ack,{claims:[row,row],missingClubs:[],hasMore:false},2026),false);
});
test("missing club receipt must match exact request details",()=>{
 const input={kind:"missing_club",name:" Club ",country:"Portugal",league:"League",city:"",division:"",basketballType:"mens",season:"2023-24"};
 const receipt={...ack,kind:"missing_club"};
 const request={id:ack.id,historical_name:"Club",country:"Portugal",league_name:"League",city:null,division:null,basketball_type:"mens",season_start_year:2023,season_end_year:2024,status:"pending"};
 const check=r=>confirmCareerClaim(input,receipt,{claims:[],missingClubs:[r],hasMore:false},2026);
 assert.equal(check(request),true);assert.equal(check({...request,basketball_type:"womens"}),false);assert.equal(check({...request,country:"Spain"}),false);
});

test("canonical UUID casing compares without weakening club or category matching",()=>{
 const letters="aabbccdd-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
 const saved={claims:[{...row,womens_team_id:letters}],missingClubs:[],hasMore:false};
 assert.equal(confirmCareerClaim({...body,id:letters.toUpperCase()},ack,saved,2026),true);
 assert.equal(confirmCareerClaim({...body,id:{toString:()=>letters}},ack,saved,2026),false);
 assert.equal(confirmCareerClaim({...body,id:letters,source:"teams"},ack,saved,2026),false);
});
for (const surface of ["../app/account/career-history.tsx","../../../components/CareerClaimIntake.tsx"]) {
 test(surface+" reads bounded pages and validates exact claim receipts",()=>{
  const source=readFileSync(new URL(surface,import.meta.url),"utf8");
  assert.match(source,/careerHistoryPage\(page\)/);
  assert.match(source,/setHistory\(data(?: as History)?\);setHistoryOffset\(page\)/);
  assert.match(source,/if\(!confirmCareerClaim\(body,ack,saved\)\)throw Error/);
  assert.match(source,/refresh\(historyOffset-100\)/);
  assert.match(source,/refresh\(historyOffset\+100\)/);
  assert.match(source,/history\.hasMore\|\|historyOffset>0/);
 });
}
