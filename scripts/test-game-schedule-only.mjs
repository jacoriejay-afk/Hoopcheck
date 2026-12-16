import assert from "node:assert/strict";
import { test } from "node:test";
import {readFileSync} from "node:fs";
import ts from "typescript";
function loadTypescript(path) {
  const source=readFileSync(new URL(path,import.meta.url),"utf8"), m={exports:{}};
  new Function("exports",ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m.exports);
  return m.exports;
}
const {fixtureFields,selectScheduleTick}=loadTypescript("../lib/live-score-schedule.ts");
const {fixtureScheduleState}=loadTypescript("../lib/game-schedule/index.ts");
test("schedule reuses eight regular reminder slots and requests Baku dates today through +7",()=>{
  const start=Date.parse("2026-12-31T20:07:00Z");
  const ticks=Array.from({length:96},(_,i)=>selectScheduleTick(new Date(start+i*900000))).filter(Boolean);
  assert.deepEqual(ticks.map(x=>x.dayOffset),[0,1,2,3,4,5,6,7]);
  assert.deepEqual(ticks.map(x=>x.date),["2027-01-01","2027-01-02","2027-01-03","2027-01-04","2027-01-05","2027-01-06","2027-01-07","2027-01-08"]);
  assert.equal(selectScheduleTick(new Date(start+15*60000)),null);
  assert.throws(()=>selectScheduleTick(new Date(NaN)));
});
test("fixture upserts preserve existing score, freshness and period columns",()=>{
  assert.deepEqual(fixtureFields({provider_game_id:"37",status:"postponed",home_score:99,away_score:88,score_updated_at:"receipt",period_label:"Final"}),{provider_game_id:"37",status:"postponed"});
});
test("future fixtures display scheduled time and explicit changes, never inferred score status",()=>{
  const now=Date.parse("2026-12-14T10:00Z"), future="2026-12-14T12:00Z", past="2026-12-14T08:00Z";
  assert.equal(fixtureScheduleState({status:"scheduled",scheduled_at:future},now).label,"Scheduled");
  assert.equal(fixtureScheduleState({status:"postponed",scheduled_at:future},now).label,"Postponed");
  assert.equal(fixtureScheduleState({status:"cancelled",scheduled_at:future},now).changed,true);
  assert.equal(fixtureScheduleState({status:"scheduled",scheduled_at:past},now).upcoming,false);
  assert.equal(fixtureScheduleState({status:"final",scheduled_at:future},now).upcoming,false);
  assert.equal(fixtureScheduleState({status:"scheduled",scheduled_at:null},now).label,"Time to be confirmed");
});
test("ordinary reminder ticks return before contacting the provider; both hubs show dates and no score labels",()=>{
  const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
  const route=read("app/api/cron/live-basketball/route.ts");
  assert.ok(route.indexOf("if (!tick) return")<route.indexOf("await fetch"));
  assert.match(route,/await sendPregameReminders\(db\);\n      if \(!tick\) return/);
  assert.match(read(".github/workflows/live-basketball-score-sync.yml"),/--data-urlencode "schedule_tick=1"/);
  const web=read("app/live-games/page.tsx");
  assert.doesNotMatch(web,/home_score|score_updated_at|Live Now|GameWinnerPrediction/);
  assert.match(web,/Game Schedule/);
  const native=read("apps/mobile/components/Scoreboard.tsx").split("export function GameFixtureCard")[1];
  assert.doesNotMatch(native,/home_score|ScoreValue|providerReceiptLabel/);
});
test("public schedule entry points describe fixtures and preserve the destination on email sign-in",()=>{
  const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
  assert.match(read("app/HomeClient.tsx"),/href="\/live-games"><span>GAME SCHEDULE<\/span><span>SEE UPCOMING GAMES/);
  assert.match(read("app/layout.tsx"),/href="\/live-games">Basketball game schedule<\/Link>/);
  const metadata=read("app/live-games/layout.tsx");
  assert.match(metadata,/title: "Basketball Game Schedule"/);
  assert.doesNotMatch(metadata,/live (?:&|and)|live games hub/i);
  const guest=read("app/live-games/page.tsx").match(/if \(!userId\) return <main[^\n]+/)?.[0]??"";
  assert.match(guest,/href=\{scheduleLoginHref\(filter\)\}/);
  assert.equal((guest.match(/Game Schedule/gi)??[]).length,1);
});

test("reminder snapshots distinguish a verified empty list from outages and truncation",()=>{
  const {verifiedReminderIds}=loadTypescript("../lib/game-schedule/reminders.ts");
  const rows=[{game_id:"fixture"}];
  assert.deepEqual(verifiedReminderIds({data:[],count:0,error:null}),[]);
  assert.deepEqual(verifiedReminderIds({data:rows,count:1,error:null}),["fixture"]);
  assert.equal(verifiedReminderIds({data:rows,count:2,error:null}),null);
  assert.equal(verifiedReminderIds({data:rows,count:null,error:null}),null);
  assert.equal(verifiedReminderIds({data:null,count:null,error:"read failed"}),null);
});


test("schedule tab links round-trip through sign-in without forwarding unrelated query data", () => {
  const { readScheduleTab, scheduleLoginHref, scheduleTabLocation } = loadTypescript("../lib/game-schedule/web-tab.ts");
  const origin = "https://hoopcheck.online";
  for (const [query, tab] of [["", "upcoming"], ["?tab=past", "past"], ["?tab=my-teams", "my-teams"], ["?tab=past&tab=my-teams", "upcoming"], ["?tab=unknown", "upcoming"]]) {
    assert.equal(readScheduleTab(query), tab);
    const login = new URL(scheduleLoginHref(tab), origin);
    assert.equal(login.pathname, "/login");
    assert.equal(readScheduleTab(new URL(login.searchParams.get("returnTo"), origin).search), tab);
  }
  assert.equal(scheduleTabLocation("?tab=upcoming&tab=my-teams", "#fixtures", "past"), "/live-games?tab=past#fixtures");
  assert.equal(scheduleTabLocation("?tab=past", "", "upcoming"), "/live-games");
});

test("web schedule uses the shared account boundary and retires reminder work on unmount", () => {
  const web=readFileSync(new URL("../app/live-games/page.tsx",import.meta.url),"utf8");
  assert.match(web,/<VerifiedAccountBoundary><PrivateGameSchedule \/><\/VerifiedAccountBoundary>/);
  assert.match(web,/useEffect\(\(\) => \(\) => \{\s*accountScope.current = "";\s*verifiedScope.current = "";\s*reminderWrite.current\?\.abort\(\);\s*reminderWrite.current = null;/);
  assert.match(web,/const stillCurrent=\(\)=>reminderWrite.current===write&&accountScope.current===scope&&verifiedScope.current===scope/);
});


test("public and native shortcuts use the canonical schedule and distinct Fan HQ destinations",()=>{
  const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
  assert.ok(read("app/HomeClient.tsx").includes("<strong>Game Schedule</strong><small>Upcoming fixtures and tip-off times</small>"));
  assert.ok(read("app/dashboard/HomeCourtSpace.tsx").includes('label:"Game Schedule",detail:"Upcoming fixtures and game chat"'));
  assert.ok(read("apps/mobile/components/RoleHub.tsx").includes('label: "Game Schedule"'));
  assert.ok(read("apps/mobile/src/native/myCourtActions.ts").includes('label: "Game Schedule", href: "/fan-live"'));
  const discovery=read("apps/mobile/components/FeatureDiscovery.tsx");
  assert.ok(discovery.includes('title:"HoopFeed",href:"/feed"'));
  assert.ok(discovery.includes('title:"Fan HQ",href:{pathname:"/dashboard",params:{workspace:"fan"}}'));
  const dashboard=read("apps/mobile/app/dashboard.tsx");
  assert.ok(dashboard.includes('workspace === "fan" && currentAccount?.user.accountType === "fan"'));
  assert.ok(dashboard.includes('supportExpanded && !showFanWorkspace'));
});


test("team profile community cards show scheduled fixtures instead of stale scores",()=>{
  const read=file=>readFileSync(new URL("../"+file,import.meta.url),"utf8");
  const team=read("components/FanTeamPosts.tsx");
  assert.doesNotMatch(team,/home_score|away_score|period_label|liveNow/);
  assert.ok(team.includes('fixtureScheduleState(g,now).upcoming'));
  assert.ok(team.includes('scheduleRefreshMs'));
  assert.ok(team.includes('openFeed:"Open Fan Group"'));
  assert.ok(team.includes('from("team_fan_group_members")'));
  assert.ok(team.includes('from("team_fan_group_moderators")'));
  assert.ok(read("app/directory/page.tsx").includes('href={category.href}'));
});


test("team community preview retires stale private results on account change and pauses hidden refreshes",()=>{
  const team=readFileSync(new URL("../components/FanTeamPosts.tsx",import.meta.url),"utf8");
  assert.ok(team.includes('active&&request===revision'));
  assert.ok(team.includes('revision++;viewerId=next;'));
  assert.ok(team.includes('setPosts([]);setGames([]);setGroupName("");'));
  assert.ok(team.includes('listener.subscription.unsubscribe()'));
  assert.ok(team.includes('window.setInterval(refreshVisible,scheduleRefreshMs)'));
  assert.ok(team.includes('document.removeEventListener("visibilitychange",refreshVisible)'));
});


test("Fan HQ skips redundant club name reads for already loaded followed clubs",()=>{
  const hub=readFileSync(new URL("../app/team-hub/page.tsx",import.meta.url),"utf8");
  assert.ok(hub.includes('filter(id=>!Object.hasOwn(names,id))'));
  assert.ok(hub.includes('if(homeIds.length)'));
  assert.ok(hub.includes('if(!current())return;'));
});
