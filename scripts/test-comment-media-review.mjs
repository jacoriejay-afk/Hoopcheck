import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { createCommentFrameReviewer, reviewCommentMedia } from "../lib/server/comment-media-review.ts";

const photo = () => sharp({ create: { width: 24, height: 24, channels: 3, background: "#af721f" } }).jpeg().toBuffer();
const sticker = alpha => sharp({ create: { width: 24, height: 24, channels: alpha ? 4 : 3, background: { r: 20, g: 60, b: 80, alpha: alpha ? 0.3 : 1 } } }).png().toBuffer();
const gif = (frames = 2) => sharp(Buffer.concat(Array.from({length: frames}, (_, index) => Buffer.alloc(24 * 24 * 3, index * 13))), {
  raw: { width: 24, height: 24 * frames, channels: 3, pageHeight: 24 },
}).gif({ delay: Array(frames).fill(100) }).toBuffer();

test("photos and transparent stickers are re-encoded and must receive explicit clearance", async () => {
  const seen = [];
  const clear = async file => { seen.push(file.type); return "clear"; };
  const image = await reviewCommentMedia("photo", await photo(), clear);
  assert.equal(image.status, "approved");
  assert.equal(image.contentType, "image/jpeg");
  assert.equal(image.frames, 1);
  const icon = await reviewCommentMedia("sticker", await sticker(true), clear);
  assert.equal(icon.status, "approved");
  assert.equal((await sharp(icon.bytes).metadata()).hasAlpha, true);
  assert.deepEqual(seen, ["image/jpeg", "image/png"]);
});
test("a later unsafe GIF frame blocks the entire animation", async () => {
  const frames = [];
  const result = await reviewCommentMedia("gif", await gif(), async file => {
    const { data } = await sharp(Buffer.from(await file.arrayBuffer())).raw().toBuffer({ resolveWithObject: true });
    frames.push(data[0]);
    return frames.length === 1 ? "clear" : "flagged";
  });
  assert.deepEqual(result, { status: "rejected" });
  assert.equal(frames.length, 2);
  assert.notEqual(frames[0], frames[1]);
});
test("only a fully cleared animation releases the canonical GIF bytes", async () => {
  const result = await reviewCommentMedia("gif", await gif(), async () => "clear");
  assert.equal(result.status, "approved");
  assert.equal(result.contentType, "image/gif");
  assert.equal((await sharp(result.bytes).metadata()).pages, 2);
});
test("provider errors and unconfirmed verdicts never return publishable bytes", async () => {
  const bytes = await photo();
  for (const deny of [async () => { throw Error("timeout"); }, async () => "unavailable", async () => undefined]) {
    assert.deepEqual(await reviewCommentMedia("photo", bytes, deny), { status: "unavailable" });
  }
});
test("opaque stickers, SVG, oversized files and long GIFs fail before review", async () => {
  const never = async () => { assert.fail("invalid bytes must never reach the review provider"); };
  assert.deepEqual(await reviewCommentMedia("sticker", await sticker(false), never), { status: "invalid" });
  assert.deepEqual(await reviewCommentMedia("photo", Buffer.from("<svg width='3' height='3'/>"), never), { status: "invalid" });
  assert.deepEqual(await reviewCommentMedia("photo", Buffer.alloc(2 * 1024 * 1024 + 1), never), { status: "invalid" });
  assert.deepEqual(await reviewCommentMedia("gif", await gif(17), never), { status: "invalid" });
});
test("the moderation adapter sends canonical bytes and requires one explicit decision", async () => {
  const frame = new File([new Uint8Array(await photo())], "photo.jpg", { type: "image/jpeg" });
  const signal = new AbortController().signal;
  assert.equal(await createCommentFrameReviewer(undefined, async () => assert.fail("no key"))(frame, signal), "unavailable");
  const clean = createCommentFrameReviewer("fixture-key", async (url, options) => {
    assert.equal(url, "https://api.openai.com/v1/moderations");
    assert.equal(options.redirect, "error");
    const payload = JSON.parse(options.body);
    assert.equal(payload.input.length, 1);
    assert.match(payload.input[0].image_url.url, /^data:image\/jpeg;base64,/);
    return Response.json({ results: [{ flagged: false }] });
  });
  assert.equal(await clean(frame, signal), "clear");
  assert.equal(await createCommentFrameReviewer("fixture-key", async () => Response.json({ results: [{ flagged: true }] }))(frame, signal), "flagged");
  assert.equal(await createCommentFrameReviewer("fixture-key", async () => Response.json({ results: [{ flagged: "false" }] }))(frame, signal), "unavailable");
});
