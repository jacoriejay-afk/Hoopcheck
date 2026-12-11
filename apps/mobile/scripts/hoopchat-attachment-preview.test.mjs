import assert from "node:assert/strict";
import { test } from "node:test";
import { imagePreviewDecision, moderatorImagePreviewDecision } from "../src/native/hoopChatAttachments.ts";

const senderId = "11111111-1111-4111-8111-111111111111";
const recipientId = "22222222-2222-4222-8222-222222222222";
const path = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.jpg";
const image = (overrides = {}) => ({
  attachment_kind: "image", attachment_mime: "image/jpeg", attachment_path: path,
  moderation_status: "approved", sender_id: senderId, ...overrides,
});

test("approved images preview for sender and recipient", () => {
  assert.deepEqual(imagePreviewDecision(image(), senderId), { type: "preview", path, mime: "image/jpeg" });
  assert.deepEqual(imagePreviewDecision(image(), recipientId), { type: "preview", path, mime: "image/jpeg" });
  assert.equal(imagePreviewDecision(image({ attachment_mime: "image/png" }), recipientId).type, "preview");
  assert.equal(imagePreviewDecision(image({ attachment_mime: "image/webp" }), recipientId).type, "preview");
});

test("pending, rejected and removed images never preview — gated placeholder instead", () => {
  for (const status of ["pending", "rejected", "removed"]) {
    for (const viewer of [senderId, recipientId]) {
      const decision = imagePreviewDecision(image({ moderation_status: status }), viewer);
      assert.equal(decision.type, "gated", `${status} for ${viewer}`);
      assert.ok(!("path" in decision), "gated decision must not carry a storage path");
    }
  }
  assert.equal(imagePreviewDecision(image({ moderation_status: "pending" }), senderId).label, "Attachment · in review");
  assert.equal(imagePreviewDecision(image({ moderation_status: "rejected" }), senderId).label, "Attachment · not approved");
  assert.equal(imagePreviewDecision(image({ moderation_status: "removed" }), senderId).label, "Attachment · removed");
});

test("malformed or non-image attachments never preview", () => {
  assert.equal(imagePreviewDecision(image({ attachment_path: null }), recipientId).type, "gated");
  assert.equal(imagePreviewDecision(image({ attachment_path: "" }), recipientId).type, "gated");
  assert.equal(imagePreviewDecision(image({ attachment_mime: "application/pdf" }), recipientId).type, "gated");
  assert.equal(imagePreviewDecision(image({ moderation_status: "unknown" }), recipientId).type, "gated");
  assert.deepEqual(imagePreviewDecision({ attachment_kind: "file", attachment_mime: "application/pdf", attachment_path: path, moderation_status: "approved", sender_id: senderId }, recipientId), { type: "none" });
  assert.deepEqual(imagePreviewDecision({ attachment_kind: "voice", attachment_mime: "audio/m4a", attachment_path: path, moderation_status: "approved", sender_id: senderId }, recipientId), { type: "none" });
  assert.deepEqual(imagePreviewDecision({ attachment_kind: null }, recipientId), { type: "none" });
});

test("moderator queue previews only still-pending images", () => {
  assert.deepEqual(moderatorImagePreviewDecision(image({ moderation_status: "pending" })), { type: "preview", path, mime: "image/jpeg" });
  for (const status of ["approved", "rejected", "removed"]) {
    assert.equal(moderatorImagePreviewDecision(image({ moderation_status: status })).type, "gated");
  }
  assert.equal(moderatorImagePreviewDecision(image({ moderation_status: "pending", attachment_path: null })).type, "gated");
  assert.deepEqual(moderatorImagePreviewDecision({ attachment_kind: "file", moderation_status: "pending" }), { type: "none" });
});
