import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../lib/hoopfeed/web-photo-budget.ts", import.meta.url), "utf8");
const { outputText, diagnostics } = ts.transpileModule(source, {
  compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  reportDiagnostics: true,
});
assert.equal(diagnostics.length, 0);
const exports = {};
new Function("exports", outputText)(exports);
const { encodeFeedPhoto, FEED_PHOTO_MAX_BYTES, FEED_PHOTO_MAX_COUNT } = exports;

const jpeg = bytes => new Blob([new Uint8Array(bytes)], { type: "image/jpeg" });

test("a JPEG over budget is re-encoded and the first in-budget result is kept", async () => {
  const qualities = [];
  const result = await encodeFeedPhoto(async quality => {
    qualities.push(quality);
    return jpeg(qualities.length === 1 ? FEED_PHOTO_MAX_BYTES + 1 : FEED_PHOTO_MAX_BYTES);
  });
  assert.deepEqual(qualities, [0.82, 0.68]);
  assert.equal(result.size, FEED_PHOTO_MAX_BYTES);
});

test("an in-budget result can be downscaled without stretching the photo", async () => {
  const attempts = [];
  await encodeFeedPhoto(async (quality, scale) => {
    attempts.push([quality, scale]);
    return jpeg(scale === 1 ? FEED_PHOTO_MAX_BYTES + 1 : FEED_PHOTO_MAX_BYTES);
  });
  assert.deepEqual(attempts, [[0.82, 1], [0.68, 1], [0.52, 1], [0.68, 0.75]]);
});

test("a synchronous browser encoder error becomes a normal retryable processing failure", async () => {
  await assert.rejects(encodeFeedPhoto(() => { throw new Error("canvas unavailable"); }), {
    message: "This photo could not be processed. Choose another photo.",
  });
});

test("invalid or persistently oversized encoder output fails without publishing", async () => {
  let calls = 0;
  await assert.rejects(encodeFeedPhoto(async () => { calls++; return jpeg(FEED_PHOTO_MAX_BYTES + 1); }), /still too large/);
  assert.equal(calls, 5);
  for (const empty of [null, jpeg(0), new Blob(["png"], { type: "image/png" })]) {
    await assert.rejects(encodeFeedPhoto(async () => empty), /could not be processed/);
  }
});

test("four maximum photos plus UTF-8 caption survive real multipart serialization under the default ingress limit", async () => {
  const payload = new FormData();
  for (let i = 0; i < FEED_PHOTO_MAX_COUNT; i++) {
    payload.append("images", await encodeFeedPhoto(async () => jpeg(FEED_PHOTO_MAX_BYTES)), "hoopfeed.jpg");
  }
  payload.append("kind", "post");
  payload.append("audience", "community");
  payload.append("post_kind", "discussion");
  payload.append("text", "篮".repeat(2000));
  payload.append("publication_id", "11111111-1111-4111-8111-111111111111");
  const request = new Request("https://example.invalid/api/hoopfeed/moderate", { method: "POST", body: payload });
  assert.ok((await request.clone().arrayBuffer()).byteLength < 4_500_000);
  const parsed = await request.formData();
  assert.deepEqual(parsed.getAll("images").map(image => image.size), Array(FEED_PHOTO_MAX_COUNT).fill(FEED_PHOTO_MAX_BYTES));
  assert.equal(parsed.get("text"), "篮".repeat(2000));
});
