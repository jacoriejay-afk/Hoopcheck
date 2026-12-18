import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { orderCommentThreads } from "../src/native/commentThreads.ts";
import { isLegacyGifOnlyReply } from "../src/native/replyGifs.ts";

const row = (id, day, parent_id = null) => ({ id, parent_id, created_at: `2026-12-${day}T12:00:00Z` });
test("thread starts sort newest first, and replies stay chronological under their parent", () => {
  const rows = [row("a2", 16, "a"), row("b", 14), row("a", 13), row("a1", 15, "a"), row("a1a", 17, "a1")];
  assert.deepEqual(orderCommentThreads(rows).map(x => [x.id, x.depth]), [["b", 0], ["a", 0], ["a1", 1], ["a1a", 2], ["a2", 1]]);
  assert.equal(rows[0].id, "a2");
});
test("absence of a visible parent does not hide the reply or recreate the parent", () => {
  const rows = [row("child", 14, "hidden"), row("loop", 13, "cycle"), row("cycle", 12, "loop"), row("child", 14, "hidden")];
  assert.deepEqual(orderCommentThreads(rows).map(x => [x.id, x.depth]), [["child", 0], ["loop", 0], ["cycle", 1]]);
});
test("new GIF-only markers cannot be sent; ordinary text is unaffected", () => {
  assert.equal(isLegacyGifOnlyReply(" [HoopCheck GIF: Swish] "), true);
  assert.equal(isLegacyGifOnlyReply("[HoopCheck GIF: Check]"), true);
  assert.equal(isLegacyGifOnlyReply("Nice shot!"), false);
  assert.equal(isLegacyGifOnlyReply("[HoopCheck GIF: Other]"), false);
  for (const file of ["../app/feed.tsx", "../components/HoopGroupsChannels.tsx", "../../../app/feed/page.tsx", "../../../app/hoopgroups/page.tsx"]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.doesNotMatch(source, /<ReplyGifPicker/);
    assert.match(source, /<ReplyGif body=/);
    assert.match(source, /isLegacyGifOnlyReply\(/);
  }
});
