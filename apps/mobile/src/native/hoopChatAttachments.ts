import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * SP-4 HoopChat attachments — validation, storage addressing and send path.
 *
 * Discipline mirrors HoopFeed media: an attachment is uploaded to a private
 * bucket first and the message row is created with
 * moderation_status = 'pending'. The database enforces the same limits
 * (migration 20261210130000) and the recipient's RLS only exposes the row
 * once moderation approves it; the sender always sees their own row and its
 * moderation state. Nothing here can self-approve an attachment.
 */
export const hoopChatAttachmentsEnabled =
  process.env.EXPO_PUBLIC_HOOPCHAT_ATTACHMENTS_ENABLED === "true";

export const ATTACHMENT_BUCKET = "hoopchat-attachments";
export const MAX_ATTACHMENT_BYTES = 26_214_400; // 25 MiB, matches bucket + DB check
export const MAX_VOICE_DURATION_MS = 300_000; // 5 minutes, matches DB check

export type AttachmentKind = "image" | "file" | "voice";
export type AttachmentModeration = "pending" | "approved" | "rejected" | "removed";

export type AttachmentDescriptor = {
  kind: AttachmentKind;
  mime: string;
  sizeBytes: number;
  durationMs?: number;
};

export type MessageAttachment = AttachmentDescriptor & {
  path: string;
  moderationStatus: AttachmentModeration;
};

const MIME_KIND: Record<string, AttachmentKind> = {
  "image/jpeg": "image",
  "image/png": "image",
  "image/webp": "image",
  "application/pdf": "file",
  "audio/m4a": "voice",
  "audio/aac": "voice",
  "audio/mpeg": "voice",
};
const EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "application/pdf": "pdf",
  "audio/m4a": "m4a",
  "audio/aac": "aac",
  "audio/mpeg": "mp3",
};

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function validateAttachment(input: {
  mime?: unknown; sizeBytes?: unknown; durationMs?: unknown;
}): AttachmentDescriptor {
  const mime = typeof input.mime === "string" ? input.mime.toLowerCase() : "";
  const kind = MIME_KIND[mime];
  if (!kind) throw Error("That file type is not supported in HoopChat.");
  if (typeof input.sizeBytes !== "number" || !Number.isInteger(input.sizeBytes)
    || input.sizeBytes < 1 || input.sizeBytes > MAX_ATTACHMENT_BYTES) {
    throw Error("Attachments must be between 1 byte and 25 MB.");
  }
  if (kind === "voice") {
    if (typeof input.durationMs !== "number" || !Number.isInteger(input.durationMs)
      || input.durationMs < 1 || input.durationMs > MAX_VOICE_DURATION_MS) {
      throw Error("Voice messages can be up to 5 minutes.");
    }
    return { kind, mime, sizeBytes: input.sizeBytes, durationMs: input.durationMs };
  }
  if (input.durationMs !== undefined && input.durationMs !== null) {
    throw Error("Only voice messages carry a duration.");
  }
  return { kind, mime, sizeBytes: input.sizeBytes };
}

/** Canonical object address: <requestId>/<messageId>.<ext> (migration policy
 * authorizes uploads by the first path segment = conversation id). */
export function attachmentStoragePath(requestId: string, messageId: string, mime: string): string {
  if (!uuid.test(requestId) || !uuid.test(messageId)) throw Error("Invalid attachment address.");
  const ext = EXTENSION[mime?.toLowerCase()];
  if (!ext) throw Error("That file type is not supported in HoopChat.");
  return `${requestId}/${messageId}.${ext}`;
}

export type OutgoingAttachmentMessage = {
  id: string;
  request_id: string;
  sender_id: string;
  body: string;
  attachment_path: string;
  attachment_mime: string;
  attachment_size_bytes: number;
  attachment_kind: AttachmentKind;
  attachment_duration_ms: number | null;
  moderation_status: "pending";
};

/** Build the exact row to insert. Attachment rows ALWAYS start pending. */
export function prepareAttachmentMessage(input: {
  requestId: string; senderId: string; caption?: string;
  descriptor: { mime?: unknown; sizeBytes?: unknown; durationMs?: unknown };
  createId: () => string;
}): OutgoingAttachmentMessage {
  const body = (input.caption ?? "").trim();
  if (body.length > 2000) throw Error("Captions can be up to 2000 characters.");
  const id = input.createId();
  if (!uuid.test(id) || !uuid.test(input.requestId) || !uuid.test(input.senderId)) {
    throw Error("Invalid attachment message.");
  }
  const descriptor = validateAttachment(input.descriptor);
  return {
    id,
    request_id: input.requestId,
    sender_id: input.senderId,
    body,
    attachment_path: attachmentStoragePath(input.requestId, id, descriptor.mime),
    attachment_mime: descriptor.mime,
    attachment_size_bytes: descriptor.sizeBytes,
    attachment_kind: descriptor.kind,
    attachment_duration_ms: descriptor.durationMs ?? null,
    moderation_status: "pending",
  };
}

export type AttachmentUploadIO = {
  upload: (path: string, mime: string) => Promise<void>;
  remove: (path: string) => Promise<void>;
};

/**
 * Upload-then-insert with cleanup: if the insert fails after a successful
 * upload, the orphaned object is removed so unmoderated media never lingers
 * in the bucket without a message row tying it to moderation.
 */
export async function sendAttachmentMessage(
  client: SupabaseClient,
  message: OutgoingAttachmentMessage,
  io: AttachmentUploadIO,
  signal: AbortSignal,
  bearer: string,
): Promise<void> {
  if (!hoopChatAttachmentsEnabled) throw Error("Attachments are unavailable in this app version.");
  if (signal.aborted) throw Error("Delivery could not be confirmed. You can retry the same message.");
  if (!/^Bearer \S+$/.test(bearer) || bearer.length > 16391) throw Error("Invalid message request.");
  await io.upload(message.attachment_path, message.attachment_mime);
  if (signal.aborted) {
    await io.remove(message.attachment_path).catch(() => undefined);
    throw Error("Delivery could not be confirmed. You can retry the same message.");
  }
  const { error } = await client.from("player_contact_messages").insert(message)
    .setHeader("Authorization", bearer).abortSignal(signal);
  if (error) {
    await io.remove(message.attachment_path).catch(() => undefined);
    if (error.code === "23505") return; // a previous attempt committed; row exists
    throw Error("Attachment could not be sent. It was removed and nothing was posted.");
  }
}

export type ImagePreviewDecision =
  | { type: "preview"; path: string; mime: string }
  | { type: "gated"; label: string }
  | { type: "none" };

type AttachmentLike = {
  attachment_kind?: unknown; attachment_mime?: unknown; attachment_path?: unknown;
  moderation_status?: unknown; sender_id?: unknown; attachment_duration_ms?: unknown;
};

const IMAGE_MIMES = ["image/jpeg", "image/png", "image/webp"];

/**
 * SP-4 image-preview gate for message history. A preview (and therefore a
 * signed-URL request for the private object) is allowed ONLY for an image
 * attachment whose moderation_status is exactly 'approved'. Pending,
 * rejected and removed images render the gated placeholder label instead —
 * for the sender too, even though the storage policy would let the sender
 * read their own object: moderation decides visibility, not storage access.
 * Non-image attachments keep the descriptor treatment ({type:"none"}).
 */
export function imagePreviewDecision(attachment: AttachmentLike, viewerId: string): ImagePreviewDecision {
  if (attachment.attachment_kind !== "image") return { type: "none" };
  const label = attachmentLabel(attachment, viewerId) ?? "Photo attachment";
  if (attachment.moderation_status !== "approved"
    || typeof attachment.attachment_path !== "string" || attachment.attachment_path.length === 0
    || typeof attachment.attachment_mime !== "string" || !IMAGE_MIMES.includes(attachment.attachment_mime)) {
    return { type: "gated", label };
  }
  return { type: "preview", path: attachment.attachment_path, mime: attachment.attachment_mime };
}

/**
 * Moderator-queue preview gate: a moderator may preview ONLY a still-pending
 * image (backed by the moderator storage policy in migration
 * 20261210132000_sp4_hoopchat_moderation_queue.sql). Anything
 * already decided or non-image gets no preview.
 */
export function moderatorImagePreviewDecision(attachment: AttachmentLike): ImagePreviewDecision {
  if (attachment.attachment_kind !== "image") return { type: "none" };
  if (attachment.moderation_status !== "pending"
    || typeof attachment.attachment_path !== "string" || attachment.attachment_path.length === 0
    || typeof attachment.attachment_mime !== "string" || !IMAGE_MIMES.includes(attachment.attachment_mime)) {
    return { type: "gated", label: "Photo attachment" };
  }
  return { type: "preview", path: attachment.attachment_path, mime: attachment.attachment_mime };
}

/** Short human label for history rendering. Never exposes the raw path. */
export function attachmentLabel(attachment: {
  attachment_kind?: unknown; attachment_duration_ms?: unknown; moderation_status?: unknown;
  sender_id?: unknown;
}, viewerId: string): string | null {
  const kind = attachment.attachment_kind;
  if (kind !== "image" && kind !== "file" && kind !== "voice") return null;
  const own = attachment.sender_id === viewerId;
  const status = attachment.moderation_status;
  if (own && status === "pending") return kind === "voice" ? "Voice message · in review" : "Attachment · in review";
  if (own && status === "rejected") return "Attachment · not approved";
  if (own && status === "removed") return "Attachment · removed";
  if (kind === "voice") {
    const seconds = typeof attachment.attachment_duration_ms === "number"
      ? Math.max(1, Math.round(attachment.attachment_duration_ms / 1000)) : null;
    return seconds ? `Voice message · ${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}` : "Voice message";
  }
  return kind === "image" ? "Photo attachment" : "File attachment";
}
