import assert from "node:assert/strict";
import { test } from "node:test";
import { linkedReelOrder, reelSharePath, requestedReelId, reelRouteSelection } from "../../../lib/hoopreels/share-link.ts";
import { nativeDestination } from "../src/native/deepLinks.ts";

const first = "11111111-1111-4111-8111-111111111111";
const second = "22222222-2222-4222-8222-222222222222";
test("native canonical Reel links retain only one validated stable post ID", () => {
  assert.equal(reelSharePath(first), "/reels?post="+first);
  assert.equal(nativeDestination("https://hoopcheck.online/reels?post="+first), "/reels?post="+first);
  assert.equal(nativeDestination("hoopcheck://reels?post="+second), "/reels?post="+second);
  assert.equal(nativeDestination("https://others.test/reels?post="+first), "/");
  assert.equal(nativeDestination("/reels?post="+first+"&post="+second), "/feed");
  assert.equal(nativeDestination("/reels?post=invalid"), "/feed");
  assert.equal(requestedReelId([first,first]), null);
  assert.equal(requestedReelId([]), null);
});
test("viewer ordering can reveal only an already-authorized, visible Reel", () => {
  const authorized = [{id:first, data:"one"}, {id:second, data:"two"}];
  assert.deepEqual(linkedReelOrder(authorized, second).map(x=>x.id), [second,first]);
  assert.deepEqual(authorized.map(x=>x.id), [first,second]);
  assert.deepEqual(linkedReelOrder(authorized.slice(0,1),second), [], "Do not autoplay another Reel when missing or filtered");
  assert.deepEqual(linkedReelOrder(authorized,null), authorized);
});
test("a Feed comment hint follows the validated post without accepting duplicates", () => {
 assert.equal(nativeDestination("/feed?post="+first+"&comments=1"), "/feed?post="+first+"&comments=1");
 assert.equal(nativeDestination("/feed?post="+first+"&comments=1&comments=1"), "/feed?post="+first);
 assert.equal(nativeDestination("/feed?post=none&comments=1"), "/feed");
 assert.equal(nativeDestination("/feed#post-"+first), "/feed?post="+first);
});

test("explicit invalid Reel targets never become a general autoplay catalog", () => {
  assert.deepEqual(reelRouteSelection([]), {kind:"catalog"});
  assert.deepEqual(reelRouteSelection([first]), {kind:"post",id:first});
  for (const values of [[""],["invalid"],[first,first],[first,second]]) {
    assert.deepEqual(reelRouteSelection(values), {kind:"invalid"});
  }
  assert.equal(nativeDestination("/reels"), "/reels");
  assert.equal(nativeDestination("/reels?post="), "/feed");
  assert.equal(nativeDestination("hoopcheck://reels?post=invalid"), "/feed");
});
