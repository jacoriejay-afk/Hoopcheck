import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { selectHomePreviewGames } from "../src/native/homeGamePreview.ts";

const dash = readFileSync(new URL("../app/dashboard.tsx", import.meta.url), "utf8");
const home = readFileSync(new URL("../components/HomeCourtside.tsx", import.meta.url), "utf8");
const explore = readFileSync(new URL("../components/ExploreLinks.tsx", import.meta.url), "utf8");
const now = Date.parse("2026-11-23T18:30:00Z");
const fixture = (id, status, scheduled_at) => ({ id, status, scheduled_at, score_updated_at: new Date(now-5*60_000).toISOString() });

test("Home header stays pinned below iPhone's top safe area", () => {
  assert.match(dash, /<SafeAreaView edges=\{\["left", "right"\]\}/);
  const pinned = dash.indexOf('<SafeAreaView edges={["top"]} pointerEvents="box-none" style={[styles.pinnedHeader,floatingHeader?styles.floatingHeader:{backgroundColor:theme.background}]}');
  const scroll = dash.indexOf('testID="dashboard-scroll"');
  const brand = dash.indexOf('<HomeBrandLockup size={width<360?28:width<400?34:37} />', pinned);
  const menu = dash.indexOf('accessibilityLabel="Open account menu"', pinned);
  assert.ok(pinned > 0 && brand > pinned && menu > pinned && brand < scroll && menu < scroll,
    "Header and account menu stay outside the scrolling content");
  assert.match(dash,/pinnedHeader: \{ zIndex:2,alignItems:"stretch"/);
  assert.match(dash,/contentContainerStyle=\{\[styles\.scroll,\{paddingTop:8\+\(floatingHeader\?scrollTop:0\),paddingBottom:[^\n]+\}\]\}/);
  assert.match(dash,/accountMenu: \{position:"absolute",zIndex:5/);
  assert.match(dash,/edges=\{\["top"\]\} pointerEvents="box-none" style=\{\[styles\.pinnedHeader,floatingHeader\?styles\.floatingHeader:\{backgroundColor:theme\.background\}\]/);
});

test("Home shows followed teams once, labels loading, and does not lose account scope checks", () => {
  assert.equal((home.match(/title=\{copy\("My Teams"\)\}/g) || []).length, 1);
  assert.doesNotMatch(home, /title="TEAMS YOU FOLLOW"/);
  assert.doesNotMatch(home, /accessibilityLabel="Find more teams"/);
  assert.match(home, /Skeleton compact rows=\{1\} label="Loading your teams/);
  assert.match(home, /snapshot\?\.scope===scope/);
  assert.match(home, /visibleConnections\(result\.data, role\)/);
});

test("Home game preview prioritizes live, then next tip-off, excluding old final games", () => {
  const data = [
    fixture("last-week-final", "final", "2026-11-17T04:00:00Z"),
    fixture("today-final", "finished", "2026-11-23T16:00:00Z"),
    fixture("tomorrow", "scheduled", "2026-11-24T19:00:00Z"),
    fixture("soon", "scheduled", "2026-11-23T19:00:00Z"),
    fixture("live", "live", "2026-11-23T17:00:00Z"),
    fixture("stale-live", "live", "2026-11-17T17:00:00Z"),
    fixture("past-scheduled", "scheduled", "2026-11-23T15:00:00Z"),
    fixture("cancelled", "cancelled", "2026-11-23T20:00:00Z"),
  ];
  assert.deepEqual(selectHomePreviewGames(data, now).map(g => g.id), ["live", "soon"]);
  assert.deepEqual(selectHomePreviewGames(data, now, 4).map(g => g.id), ["live", "soon", "tomorrow"]);
  assert.deepEqual(selectHomePreviewGames([data[0], data[1], data[5]], now), []);
  assert.match(home, /followed\.has\(game\.team_id\)[\s\S]*followed\.has\(game\.opponent_team_id\)[\s\S]*fixtureScheduleState\(game,clockMs\)\.upcoming/);
  assert.match(home, /title="The Brief"/);
});

test("Home excludes unknown kickoffs and avoids old score panels when no active games", () => {
  assert.deepEqual(selectHomePreviewGames([
    fixture("missing", "scheduled", null),
    fixture("invalid", "live", "unknown"),
    fixture("future-final", "final", "2026-11-24T18:00:00Z"),
  ], now), []);
  assert.match(home, /!previewGames\.length\?<HomePanelMessage[^\n]+title="No upcoming fixtures" detail="Games from teams you follow will show here\."/);
  assert.match(home, /GameFixtureCard game=\{game\}/);
});

test("Home offers quick access and keeps Search directories without changing directory navigation", () => {
  assert.match(dash, /accessibilityLabel="Explore basketball directories"/);
  assert.match(dash, /router\.push\("\/search"\)/);
  assert.match(readFileSync(new URL("../app/search.tsx", import.meta.url), "utf8"), /<ExploreLinks compact hideCoreDirectories \/>/);
  assert.match(explore, /compact = false/);
  assert.match(explore, /flexWrap: "wrap"/);
  assert.match(explore, /width: "48%"/);
  assert.match(explore, /!publicOnly \|\| index < 5/);
  for (const route of ['"/teams"', '"/womens"', '"/coaches"', '"/leagues"', '"/players"']) {
    assert.ok(explore.includes(route), "Kept directory entry: " + route);
  }
});

test("Eligible HoopFeed empty state is actionable and preserves membership gating", () => {
  assert.match(home, /No community posts yet/);
  assert.match(home, /!feedAccess\?<HomePanelMessage[^\n]+detail="Community posts require an eligible membership\."/);
  assert.match(home, /cta=\{feedAccess\?"Open HoopFeed":undefined\} onPress=\{\(\)=>router\.push\("\/feed"\)\}/);
});


test("Home expires live provider receipts even without a new request, using the same clock for preview and score", () => {
  const live = fixture("expires", "live", "2026-11-23T17:00:00Z");
  assert.equal(selectHomePreviewGames([live], now).length, 1);
  assert.deepEqual(selectHomePreviewGames([live], now + 26 * 60_000), []);
  assert.match(home, /const active = useActiveScreen\(\)/);
  assert.match(home, /if \(!active \|\| !gameAccess\) return;\s*setClockMs\(Date.now\(\)\)/);
  assert.match(home, /setInterval\(\(\) => setClockMs\(Date.now\(\)\), 30_000\)/);
  assert.match(home, /clearInterval\(ticker\)/);
  assert.match(home, /<GameFixtureCard game=\{game\}[^>]+nowMs=\{clockMs\}/);
  const liveScreen = readFileSync(new URL("../app/fan-live.tsx", import.meta.url), "utf8");
  assert.match(liveScreen, /filter\(item=>past\?Date\.parse\(item\.scheduled_at\|\|""\)<clockMs:fixtureScheduleState\(item,clockMs\)\.upcoming\)/);
});

test("Home reserves verified court space and keeps the scroll viewport above tabs",()=>{
  assert.match(home,/if\(loading&&!account&&!offline\)return <View testID="home-court-placeholder"/);
  assert.match(home,/accessibilityLabel=\{copy\("Loading your court…"\)\}/);
  const pending=home.slice(home.indexOf('testID="home-court-placeholder"'),home.indexOf('if(!account&&safeTeams!==null)'));
  assert.ok(pending.indexOf('title="From HoopFeed"')<pending.indexOf('{teamsRail}'));
  assert.match(pending,/<MyCourtActionSlots fontScale=\{fontScale\}/);
  assert.doesNotMatch(pending,/onPress=|<MyCourtActions /);
  assert.doesNotMatch(home,/accessibilityLabel="Search basketball directory"/);
  const tabs=readFileSync(new URL("../components/TabBar.tsx",import.meta.url),"utf8");
  assert.match(tabs,/paddingBottom: insets.bottom/); assert.match(tabs,/const floating=usesFloatingMainDock\(path,Platform.OS\)/); assert.match(tabs,/floating\?\{position:"absolute",bottom:0/);
  const categories=readFileSync(new URL("../components/ReferenceCourt.tsx",import.meta.url),"utf8");
  assert.match(categories,/grid && \(item.title === "Alerts" \|\| item.title === "Reviews" \|\| item.title === "Men’s basketball"\)/);
});

test("signed-in Home has one animated brand lockup and reserves a compact accessible greeting", () => {
  const banner = readFileSync(new URL("../components/HomeWelcomeBanner.tsx", import.meta.url), "utf8");
  const member = banner.slice(banner.indexOf("const greeting ="));
  assert.equal((dash.match(/<HomeBrandLockup /g) || []).length, 1);
  assert.match(banner,/entering=\{reduced \? undefined : homeBrandEnter\}/);
  assert.match(member, /minHeight=24\+Math.ceil\(84\*scale\)/);
  assert.match(member,/toLocaleDateString/);
  assert.doesNotMatch(member,/router\.push|tip-off-home-actions/);
});
