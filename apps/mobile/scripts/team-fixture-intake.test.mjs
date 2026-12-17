import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import test from "node:test";
import {fixtureChangePayload,parseUtcTipoff,readHomeFixtures,readProposalReceipt} from "../../../lib/team-hq/fixture-proposals.ts";
import {teamFixtureIntakeRole} from "../src/native/teamFixtureIntake.ts";
const id=n=>`${String(n).padStart(8,"0")}-0000-4000-8000-000000000000`;
const team=id(1),league=id(2),fixture={id:id(3),team_id:team,league_id:league,opponent_team_id:id(4),scheduled_at:"2027-02-01T12:00:00Z",opponent_name:"Away",status:"scheduled"};
function transport(rows){
 const calls=[];const q={then(f,r){return Promise.resolve({data:rows,error:null}).then(f,r);}};
 for(const m of ["select","eq","in","order","limit","setHeader","abortSignal"])q[m]=(...args)=>(calls.push([m,...args]),q);
 return {calls,db:{from(name){assert.equal(name,"fan_live_games");return q;}}};
}
test("same home-club and league proof is preserved and cross-scope rows are rejected",async()=>{
 const f=transport([fixture]),signal=new AbortController().signal;
 const {rows}=await readHomeFixtures(f.db,team,league,"fixture",signal);
 assert.deepEqual(f.calls.filter(c=>c[0]==="eq"),[["eq","team_id",team],["eq","league_id",league]]);
 assert.ok(f.calls.some(c=>c[0]==="setHeader"&&c[2]==="Bearer fixture"));
 assert.equal(rows[0].scheduledAt,fixture.scheduled_at);
 for(const data of [[{...fixture,team_id:id(5)}],[{...fixture,league_id:id(5)}],[fixture,fixture],[{...fixture,status:"live"}]])
  await assert.rejects(readHomeFixtures(transport(data).db,team,league,"fixture",signal));
});
test("lifecycle writes submit exact prior UTC tipoff and no user, approval or venue override",()=>{
 const saved={id:fixture.id,name:"Away",scheduledAt:fixture.scheduled_at,status:"scheduled"};
 assert.deepEqual(fixtureChangePayload("reschedule",saved,"2027-02-02T12:00"," official "),{
  p_game:fixture.id,p_expected_tipoff:fixture.scheduled_at,p_kind:"reschedule",p_new_tipoff:"2027-02-02T12:00:00.000Z",p_evidence:"official"
 });
 for(const kind of ["postpone","cancel"])assert.equal(fixtureChangePayload(kind,saved,"","official").p_new_tipoff,null);
 assert.throws(()=>fixtureChangePayload("postpone",{...saved,status:"postponed"},"","official"));
 assert.throws(()=>fixtureChangePayload("reschedule",saved,"2027-02-01T12:00","official"));
 assert.equal(parseUtcTipoff("2027-02-30T12:00"),null);
 assert.throws(()=>readProposalReceipt({id:fixture.id,status:"verified"}));
 assert.throws(()=>readProposalReceipt({id:fixture.id,status:"pending",venue:"extra"}));
 assert.equal(readProposalReceipt({id:fixture.id,status:"pending"}).status,"pending");
});
test("web and native entry points wire isolated fixture change RPC and native routes do not widen roles",()=>{
 const file=p=>readFileSync(new URL(p,import.meta.url),"utf8");
 assert.deepEqual(["manager","club_admin","coach","player","admin","fan"].map(teamFixtureIntakeRole),[true,true,false,false,false,false]);
 const native=file("../app/account/team-fixtures.tsx"),account=file("../app/account.tsx"),web=file("../../../components/ManagerGameSubmissions.tsx"),cutoff=file("../../../app/team-dashboard/game-submissions/page.tsx");
 assert.match(account,/nativeTeamFixtureIntakeEnabled && teamFixtureIntakeRole\(accountType\)[^\n]+account\/team-fixtures/);
 assert.match(native,/operation==="club"/);
 assert.match(native,/rpc="hoopdata_submit_manager_fixture_change"/);
 assert.match(native,/\.eq\("team_directory","men"\)/);
 assert.match(native,/await assertCurrent\(\);\s*const key=/);
 assert.match(web,/operation="hoopdata_submit_manager_fixture_change"/);
 assert.match(cutoff,/process.env.VERCEL_ENV==="preview"&&process.env.HOOPDATA_MANAGER_PREVIEW_ENABLED==="true"/);
 assert.match(cutoff,/process.env.VERCEL_ENV==="production"&&process.env.HOOPDATA_MANAGER_FIXTURE_LIFECYCLE_READY==="true"&&process.env.NEXT_PUBLIC_HOOPDATA_MANAGER_FIXTURE_LIFECYCLE_READY==="true"/);
 assert.match(cutoff,/HOOPDATA_MANAGER_FIXTURE_LIFECYCLE_READY/);
});

test("website Arena card uses only the existing gated read-only status handler",()=>{
 const screen=readFileSync(new URL("../../../components/ManagerArenaSetupStatus.tsx",import.meta.url),"utf8");
 const page=readFileSync(new URL("../../../app/team-dashboard/game-submissions/page.tsx",import.meta.url),"utf8");
 assert.match(page,/NATIVE2_ARENA_CLUB_STATUS_ENABLED==="true".*ManagerArenaSetupStatus/);
 assert.match(screen,/new URL\("\/api\/native2\/arena-club-status",window.location.origin\)/);
 assert.match(screen,/parseClubSetup\(await response.json\(\),teamId\)/);
 assert.match(screen,/current.data.session.access_token!==token/);
 assert.doesNotMatch(screen,/service_role|\.insert\(|\.update\(|\.rpc\(/);
});

test("production advertises fixture proposals, not unreviewed score intake",()=>{
 const web=readFileSync(new URL("../../../components/ManagerGameSubmissions.tsx",import.meta.url),"utf8");
 const page=readFileSync(new URL("../../../app/team-dashboard/game-submissions/page.tsx",import.meta.url),"utf8");
 assert.match(web,/kind==="result"&&!legacyResultPreview/);
 assert.match(page,/legacyResultPreview=\{preview\}/);
});
