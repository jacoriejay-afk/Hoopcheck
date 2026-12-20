import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";
const source = readFileSync(new URL("../app/feed.tsx", import.meta.url), "utf8");
test("blocking is available for other authors even in ordinary HoopFeed", () => {
  assert.match(source, /const menuPost=uid&&focused&&canRead&&blocksVerified&&!reels&&postMenu\?\.scope===scope\?displayPosts\.find/);
  assert.match(source, /menuPost\.author_id===uid\?<Button[\s\S]*?<FeedReport key=[\s\S]*?<Button secondary accessibilityLabel=\{feedLabel\("blockAccount"\)\}/);
  assert.match(source, /!blocksVerified \|\| !isFeedId\(authorId\) \|\| authorId === uid/);
});
test("all feed modes require verified, account-scoped blocking and exclude blocked authors", () => {
  assert.match(source, /blocksVerified = focused && blockedCreators\.owner === uid && blockedCreators\.ready && !blockedCreators\.failed/);
  assert.match(source, /canRead && blocksVerified && rows\.scope === scope/);
  assert.match(source, /visibleTimelineRows = preserveCoveredTimeline \? rows\.posts\.filter/);
  assert.match(source, /data=\{visibleTimelineRows\}/);
  assert.match(source, /preserveCoveredTimeline = canRead [^\n]+ !blocksVerified && blockedCreators\.owner===uid [^\n]+ !blockedCreators\.failed && rows\.scope===scope/);
  assert.match(source, /opacity:preserveCoveredTimeline\?0:1[^>\n]+pointerEvents=\{preserveCoveredTimeline\?"none":"auto"\}[^>\n]+accessibilityElementsHidden=\{preserveCoveredTimeline\}/);
  assert.match(source, /inView=cell&&focused&&blocksVerified/);
  assert.match(source, /!blockedCreators\.ids\.includes\(post\.author_id\)/);
  assert.match(source, /data\.length > 500/);
  assert.match(source, /session\.session\.user\.id !== uid/);
  assert.match(source, /\[uid, canRead, policyFocused, blocksVersion\]/);
});
test("blocking uses verified bearer and owner-scoped insert, then refreshes block list", () => {
  assert.match(source, /const accessToken = await token\(\)/);
  assert.match(source, /insert\(\{ blocker_id: uid, blocked_id: authorId \}\)\.setHeader/);
  assert.match(source, /setBlocksVersion\(version => version \+ 1\)/);
});

test("comment requests are scoped to account, navigation and latest request",()=>{
  assert.match(source,/readFeedComments\(supabase, postId, offset, owner\)/);
  assert.match(source,/commentEpoch\.current === epoch && commentRequests\.current\.get\(postId\) === requestId/);
  assert.match(source,/if \(!isCurrent\(\)\) return/);
  assert.match(source,/commentRequests\.current\.clear\(\)/);
  assert.match(source,/if\(commentEpoch\.current!==epoch\|\|viewer\.current\.scope!==scope\|\|viewer\.current\.uid!==uid\|\|!viewer\.current\.canRead\)return/);
});


test("HoopFeed pending actions are caller-scoped and stale navigation cannot start or update a mutation",()=>{
  const source=readFileSync(new URL("../app/feed.tsx",import.meta.url),"utf8");
  assert.match(source,/requestKey\.startsWith\(\x60\$\{uid\}:\x60\)/);
  assert.match(source,/if \(!uid \|\| viewer\.current\.scope !== scope \|\| !viewer\.current\.canRead\) return;/);
  assert.match(source,/setPending\(value => \(\{ \.\.\.value, \[requestKey\]: true \}\)\)/);
  assert.match(source,/delete next\[requestKey\]/);
  assert.match(source,/viewer\.current\.scope === scope && viewer\.current\.canRead\) setSaved/);
});
