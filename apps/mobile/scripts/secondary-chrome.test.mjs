import assert from "node:assert/strict";
import { test } from "node:test";
import { secondaryBack, secondaryTitle } from "../src/native/secondaryChrome.ts";
import { nativeNavigationText } from "../src/native/navigationCopy.ts";

test("cold links return to a useful parent without adding back actions to primary screens", () => {
  assert.equal(secondaryBack("teams/[id]", true), "/teams");
  assert.equal(secondaryBack("womens/leagues/[id]", true), "/womens");
  assert.equal(secondaryBack("account/edit", true), "/account");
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
    assert.notEqual(nativeNavigationText(locale,"Game Schedule"),"Game Schedule",locale);
  }
});
