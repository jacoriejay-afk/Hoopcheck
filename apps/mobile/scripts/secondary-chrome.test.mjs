import assert from "node:assert/strict";
import { test } from "node:test";
import { nativeStatusBarStyle, secondaryBack, secondaryTitle } from "../src/native/secondaryChrome.ts";
import { nativeNavigationText } from "../src/native/navigationCopy.ts";

test("cold links return to a useful parent without adding back actions to primary screens", () => {
  assert.equal(secondaryBack("teams/[id]", true), "/teams");
  assert.equal(secondaryBack("womens/leagues/[id]", true), "/womens/leagues");
  assert.equal(secondaryBack("team-hub/groups/[teamId]", true), "/team-hub/groups");
  assert.equal(secondaryBack("account/edit", true), "/account");
  for (const route of ["account/delete","account/security","account/privacy-center","account/policies"]) assert.equal(secondaryBack(route,true),"/settings");
  assert.equal(secondaryBack("game-schedule", true), "/dashboard");
  assert.equal(secondaryBack("account/edit", false), "/");
  for (const primary of ["index","dashboard","search","feed","account","messages","sign-in"]) {
    assert.equal(secondaryBack(primary, true), null);
  }
});

test("known screens and navigation translations do not surface internal route slugs", () => {
  assert.equal(secondaryTitle("account/agent-studio","account/agent-studio"),"Agent Studio");
  assert.equal(secondaryTitle("teams/[id]","Club profile"),"Club profile");
  assert.equal(secondaryTitle("not-a-screen"),"HoopCheck");
  for (const locale of ["es","fr","de","tr","pt","it","el","ar","ru","az","pl","zh","ja","sr","fi","he","lt","uk"]) {
    for (const label of ["Game Schedule","Player profile","Team profile","League profile","Coach profile","Find a coach","Club group","Page unavailable","Account security","Write a review"]) {
      assert.notEqual(nativeNavigationText(locale,label),label,locale);
    }
  }
});


test("shared Glass headers match status icon contrast to the appearance", () => {
  for (const path of ["/teams/club-123","/womens/club-234","/womens/club-234/"]) {
    assert.equal(nativeStatusBarStyle(path,false),"dark");
    assert.equal(nativeStatusBarStyle(path,true),"light");
  }
  for (const path of ["/womens/leagues","/womens/leagues/","/womens/leagues/123","/teams/123/review","/account"]) {
    assert.equal(nativeStatusBarStyle(path,false),"dark");
    assert.equal(nativeStatusBarStyle(path,true),"light");
  }
});

test("detail headers and forms stay in flow without covering content", async () => {
  const { usesFloatingDetailHeader } = await import("../src/native/secondaryChrome.ts");
  for (const route of ["teams/[id]","womens/[id]","leagues/[id]","womens/leagues/[id]","players/[id]","coaches/[id]"]) {
    assert.equal(usesFloatingDetailHeader(route,"ios"),false,route);
    assert.equal(usesFloatingDetailHeader(route,"android"),false,route);
    assert.equal(usesFloatingDetailHeader(route,"web"),false,route);
  }
  for (const route of ["teams/[id]/review","players","search","feed","settings","account/edit"]) {
    assert.equal(usesFloatingDetailHeader(route,"ios"),false,route);
  }
});
