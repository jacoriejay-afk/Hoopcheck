import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { collectionKind, filterCollection } from "../src/native/savedCollection.ts";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
test("collection selectors accept only known literal values", () => {
  assert.equal(collectionKind("teams"),"teams");
  assert.equal(collectionKind("players"),"players");
  for(const value of [undefined,null,["teams"],"jobs","leagues","constructor","../account"]) assert.equal(collectionKind(value),null);
});
test("collection filters only existing visible follow rows and does not mutate them", () => {
  const rows = Object.freeze([{target_type:"team"},{target_type:"player",account_type:"player"},{target_type:"player",account_type:"manager"},{target_type:"fan"}]);
  assert.deepEqual(filterCollection(rows,"teams"),[rows[0]]);
  assert.deepEqual(filterCollection(rows,"players"),[rows[1]]);
  assert.deepEqual(filterCollection(rows,null),rows);
  assert.equal(rows.length,4);
});
test("account exposes only supported collections under verified account access", () => {
  const source=read("../app/account.tsx");
  assert.match(source,/canBrowsePlayers\(account.user.accountType\) \? <AccountRow icon="person-outline" title="Followed players"/);
  assert.match(source,/account.features.canReadHoopFeed \? <AccountRow icon="bookmark-outline" title="Saved posts"/);
  assert.doesNotMatch(source,/title="Saved (jobs|leagues)"/);
});
test("collection destinations retain account scoping, role gates and existing bookmark reads", () => {
  const connections=read("../app/connections.tsx");
  assert.match(connections,/if \(!uid \|\| !role \|\| collectionDenied\)/);
  assert.match(connections,/collectionDenied \? \[\] : filterCollection\(current\?\.rows/);
  assert.match(connections,/after.data.session.access_token !== before.data.session.access_token/);
  const feed=read("../app/feed.tsx");
  assert.match(feed,/if \(\(params.collection !== "saved" && params.collection !== "mine"\) \|\| linkedId \|\| initialReels\) \{ collectionEntry.current = null; return; \}/);
  assert.match(feed,/if \(!uid \|\| !canRead\) return/);
  assert.match(feed,/collectionEntry.current\?\.owner === uid && collectionEntry.current.collection === params.collection && collectionEntry.current.consumed/);
  assert.match(feed,/collectionEntry.current = \{ owner: uid, collection: params.collection, consumed: true \}/);
  assert.match(feed,/setSavedMode\(\{ owner: uid, enabled: params.collection === "saved" \}\)/);
  assert.match(feed,/setExplore\(\{ owner: uid, active: params.collection === "mine", search: "", applied: "", filter: "all", target: params.collection === "mine" \? "mine" : "posts" \}\)/);
  assert.match(feed,/const savedOnly = !reels && savedMode.owner === uid && savedMode.enabled/);
  assert.match(feed,/const exploring = !reels && !savedOnly && explore.owner === uid && explore.active/);
  assert.match(feed,/savedOnly \? readSavedFeedPage/);
  assert.match(feed,/exploring \? readExploreFeedPage\(supabase,uid,exploreFilter,exploreSearch,exploreTarget,cursor,undefined,signal\)/);
  const client=read("../src/native/feedClient.ts");
  assert.match(client,/if \(target === "mine"\) query = query.eq\("author_id",userId\).neq\("post_kind","story"\)/);
});
