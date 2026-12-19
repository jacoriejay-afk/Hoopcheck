import assert from "node:assert/strict";
import test from "node:test";
import { releaseNoticeKey } from "../src/native/releaseNotice.ts";

test("only the exact configured release announcement revision can be dismissed", () => {
  assert.equal(releaseNoticeKey("27", 27), "hoopcheck:release-notice:v1:27");
  for (const [value, revision] of [[undefined, 27], ["27", 28], ["27", undefined], ["0", 0], ["027", 27], ["27x", 27], ["2147483647", 2147483647]]) {
    assert.equal(releaseNoticeKey(value, revision), null);
  }
  assert.notEqual(releaseNoticeKey("28", 28), releaseNoticeKey("27", 27));
});
