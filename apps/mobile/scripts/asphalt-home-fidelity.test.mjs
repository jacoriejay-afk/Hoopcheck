import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { asphaltHomeSurface, asphaltInitials } from "../src/native/asphaltHome.ts";
const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");

test("Asphalt keeps the blacktop visible behind Home panels in every appearance", () => {
  for (const mode of ["asphalt", "light", "darker", "orange"]) {
    const material = asphaltHomeSurface(mode);
    assert.match(material.panel, /^rgba\(/);
    assert.ok(material.courtOpacity > 0 && material.courtOpacity <= 1);
  }
  assert.equal(asphaltInitials(" Pro Hooper "), "PH");
  assert.equal(asphaltInitials("姚 明"), "姚明");
  assert.equal(asphaltInitials(""), "");
  assert.notEqual(asphaltHomeSurface("light").frame, asphaltHomeSurface("asphalt").frame);
});
test("Home places searchable directory, identity, fixtures, feed and followed teams in reference order without synthetic data", () => {
  const dashboard = read("app/dashboard.tsx"), court = read("components/HomeCourtside.tsx");
  assert.ok(dashboard.indexOf('accessibilityLabel="Search basketball directory"') < dashboard.indexOf("<HomeWelcomeBanner member="));
  assert.doesNotMatch(dashboard, /<AsphaltBackdrop/);
  assert.match(court, /const teamsRail=<View[^\n]+testID="home-my-teams">\s*<ArenaHeading title=\{copy\("My Teams"\)\}/);
  const verifiedReturn=court.slice(court.indexOf('return <View style={{gap:12,marginBottom:8}}>'));
  assert.ok(verifiedReturn.indexOf('title="From HoopFeed"') >= 0 && verifiedReturn.indexOf('title="From HoopFeed"') < verifiedReturn.indexOf("{teamsRail}"));
  assert.ok(court.indexOf('title="The Brief"') < court.indexOf('title="From HoopFeed"'));
  assert.match(court, /fixtureScheduleState\(game,clockMs\)\.upcoming/);
  assert.match(court, /get_public_follow_list/);
  assert.match(court, /followTeams.slice\(0,4\)/);
  assert.ok(court.indexOf('title="The Brief"') < court.indexOf("{afterFixtures}"));
  assert.doesNotMatch(dashboard + court, /Pro Hooper|Blacktop Kings|Top Rated Teams|score override/);
});
test("Large decimal typography reuses the authorized team review and real five-point scale", () => {
  const review = read("components/ClubPlayerReviews.tsx");
  const scorer = read("components/team-reference.tsx");
  assert.match(review, /<TeamReviewStars rating=\{review.overall_rating\} prominent/);
  assert.match(scorer, /rating < 0 \|\| rating > 5/);
  assert.match(scorer, /unit.type==="decimal"\?\{color:theme.accentText\}/);
  assert.match(scorer, /accessibilityLabel=\{copy.stars\(displayRating, formatNativeNumber\(language, 5\)\)\}/);
});
