import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("compact V3 removes oversized editorial captions without dropping data features", () => {
  const banner = read("../components/CourtsideBanner.tsx");
  const home = read("../components/HomeCourtside.tsx");
  const player = read("../app/players/[id].tsx");
  const feed = read("../app/feed.tsx");
  const live = read("../app/fan-live.tsx");
  const groups = read("../app/team-hub/groups/index.tsx");
  assert.doesNotMatch(banner, /THE GAME IS YOURS|A basketball story worth following/);
  assert.doesNotMatch(home, /LIVE & NEXT|YOUR PEOPLE|WATCH & SHARE/);
  assert.doesNotMatch(player, /A basketball story worth following/);
  assert.match(home, /ArenaHeading/);
  assert.match(read("../app/dashboard.tsx"), /tier:currentAccount\.hasPaidMembership\?currentAccount\.tier:"free"/);
  assert.doesNotMatch(read("../components/HomeWelcomeBanner.tsx"), /member\.tier/);
  assert.match(home, /get_public_follow_list/);
  assert.match(groups, /<GroupMasthead/);
  assert.doesNotMatch(live, /CourtsideBanner/);
  assert.match(read("../app/_layout.tsx"), /name="fan-live" options=\{\{ title: "Game Schedule"/);
  assert.match(live, /<GameFixtureCard game=\{item\}/);
  assert.doesNotMatch(feed, /CourtsideBanner/, "Build 11 removes redundant HoopFeed hero");
  assert.match(feed, /<OrangeIdentityHeader/, "Feed keeps the real shared header");
  assert.match(feed, /borderBottomColor:selected\?theme.accent:"transparent"/);
  assert.match(feed, /canReadHoopFeed/);
  assert.match(live, /canUseLiveGameChat/);
  assert.match(groups, /readClubGroups/);
  assert.match(player, /readAuthorizedPlayer/);
});

test("navigation switches tabs immediately and preserves accessible selection without waiting for its spring", () => {
  const tabs = read("../components/TabBar.tsx");
  const theme = read("../src/theme.ts");
  const motion = read("../src/motion/Provider.tsx");
  assert.match(tabs, /<DockGlyph icon=\{item.icon\} active=\{item.active\} current=\{current\} reduced=\{reduced\}/);
  assert.match(read("../components/ArenaIcon.tsx"), /strokeWidth: active \? 2\.2 : 1\.75/);
  assert.doesNotMatch(tabs, /withSequence|onPanResponderMove/);
  assert.doesNotMatch(read("../app/_layout.tsx"), /RouteFade/);
  assert.match(tabs, /accessibilityRole="tablist"/);
  assert.match(tabs, /accessibilityState=\{\{selected:current(?:,busy:cameraBusy)?\}\}/);
  assert.match(motion, /ReducedMotionConfig/);
  assert.match(theme, /ios: "System", android: "sans-serif", default: "system-ui"/);
  assert.match(theme, /featuredPadding: 16/);
  assert.match(theme, /height: 60/);
});
