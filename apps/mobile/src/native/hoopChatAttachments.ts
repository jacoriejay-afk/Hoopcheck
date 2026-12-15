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
  const kind = Object.prototype.hasOwnProperty.call(MIME_KIND, mime) ? MIME_KIND[mime] : undefined;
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
  const normalizedMime = mime.toLowerCase();
  const ext = Object.prototype.hasOwnProperty.call(EXTENSION, normalizedMime) ? EXTENSION[normalizedMime] : undefined;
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
  return Object.freeze({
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
  } as const);
}

export type AttachmentUploadIO = {
  // The uploader must not overwrite an existing object.
  upload: (path: string, mime: string) => Promise<void>;
  /** @deprecated Cleanup of an unlinked upload must be fenced server-side. */
  remove?: (path: string) => Promise<void>;
};

const uploads = new WeakMap<OutgoingAttachmentMessage, string>();
const inFlight = new WeakSet<OutgoingAttachmentMessage>();

function unconfirmed() {
  return Error("Attachment delivery could not be confirmed. Retry the same attachment.");
}

async function confirmAttachment(
  client: SupabaseClient,
  message: OutgoingAttachmentMessage,
  signal: AbortSignal,
  bearer: string,
) {
  if (signal.aborted) return false;
  try {
    const { data, error } = await client.from("player_contact_messages")
      .select("body,attachment_path,attachment_mime,attachment_size_bytes,attachment_kind,attachment_duration_ms")
      .eq("id", message.id).eq("request_id", message.request_id).eq("sender_id", message.sender_id)
      .setHeader("Authorization", bearer).abortSignal(signal).maybeSingle();
    return !signal.aborted && !error && !!data
      && data.body === message.body
      && data.attachment_path === message.attachment_path
      && data.attachment_mime === message.attachment_mime
      && data.attachment_size_bytes === message.attachment_size_bytes
      && data.attachment_kind === message.attachment_kind
      && data.attachment_duration_ms === message.attachment_duration_ms;
  } catch {
    return false;
  }
}

/**
 * Upload privately, then insert the pending row. An insert failure (including
 * abort or unique violation) may mean the row already committed. Never remove
 * the object client-side: a lookup cannot fence a concurrent or still-running
 * insert. Only acknowledge a retry when the exact sender-scoped row matches.
 * Reuse the same prepared, immutable message when retrying within this session.
 */
export async function sendAttachmentMessage(
  client: SupabaseClient,
  message: OutgoingAttachmentMessage,
  io: AttachmentUploadIO,
  signal: AbortSignal,
  bearer: string,
): Promise<void> {
  if (!hoopChatAttachmentsEnabled) throw Error("Attachments are unavailable in this app version.");
  return deliverAttachmentMessage(client,message,io,signal,bearer);
}

export async function sendWebAttachmentMessage(
  client: SupabaseClient, message: OutgoingAttachmentMessage,
  io: AttachmentUploadIO, signal: AbortSignal, bearer: string,
): Promise<void> {
  if (process.env.NEXT_PUBLIC_HOOPCHECK_HOOPCHAT_ATTACHMENTS_ENABLED !== "true" ||
      process.env.NEXT_PUBLIC_HOOPCHECK_HOOPCHAT_WEB_UPLOAD_ENABLED !== "true" ||
      (message.attachment_kind !== "image" && message.attachment_kind !== "file"))
    throw Error("Attachments are unavailable in this app version.");
  return deliverAttachmentMessage(client,message,io,signal,bearer);
}

async function deliverAttachmentMessage(
  client: SupabaseClient, message: OutgoingAttachmentMessage,
  io: AttachmentUploadIO, signal: AbortSignal, bearer: string,
): Promise<void> {
  if (signal.aborted || inFlight.has(message)) throw unconfirmed();
  if (typeof bearer !== "string" || !/^Bearer \S+$/.test(bearer) || bearer.length > 16391) throw Error("Invalid message request.");
  const { id, request_id, sender_id, body, attachment_path, attachment_mime, attachment_kind, attachment_size_bytes, attachment_duration_ms, moderation_status } = message;
  const descriptor = validateAttachment({
    mime: attachment_mime, sizeBytes: attachment_size_bytes, durationMs: attachment_duration_ms,
  });
  if (!uuid.test(sender_id) || typeof body !== "string" || body.length > 2000
      || descriptor.mime !== attachment_mime || descriptor.kind !== attachment_kind
      || attachment_path !== attachmentStoragePath(request_id, id, attachment_mime)
      || moderation_status !== "pending") throw Error("Invalid attachment request.");
  // The snapshot prevents a mutable clone from changing what gets sent while
  // upload is in flight. Confirmation never includes private content in the URL.
  const row = { id, request_id, sender_id, body, attachment_path, attachment_mime, attachment_kind, attachment_size_bytes, attachment_duration_ms, moderation_status };
  const fingerprint = JSON.stringify(row);
  inFlight.add(message);
  try {
    if (uploads.get(message) !== fingerprint) {
      try {
        await io.upload(row.attachment_path, row.attachment_mime);
        uploads.set(message, fingerprint);
      } catch {
        // A storage collision is not proof this client uploaded these bytes.
        if (await confirmAttachment(client, row, signal, bearer)) return;
        throw unconfirmed();
      }
    }
    if (signal.aborted) throw unconfirmed();
    try {
      const { error } = await client.from("player_contact_messages").insert(row)
        .setHeader("Authorization", bearer).abortSignal(signal);
      if (!signal.aborted && !error) return;
    } catch {
      // Some transports throw instead of returning an error response.
    }
    if (await confirmAttachment(client, row, signal, bearer)) return;
    throw unconfirmed();
  } finally {
    inFlight.delete(message);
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
