import type { SupabaseClient } from "@supabase/supabase-js";
import type { AttachmentKind, AttachmentModeration } from "./hoopChatAttachments.ts";

/**
 * SP-4 HoopChat attachment moderation queue — moderator data path.
 *
 * The queue reads through the SECURITY DEFINER RPC
 * public.list_pending_hoopchat_attachments (migration 20261210132000),
 * which re-checks the moderator role and returns pending attachments only.
 * A direct table read cannot work for the queue: the pre-existing
 * RESTRICTIVE Report/Block guard (post16_contact_message_block_guard)
 * scopes direct reads of player_contact_messages to conversation
 * participants, and a moderator is not a participant. Decisions go through
 * the SECURITY DEFINER RPC public.moderate_hoopchat_attachment, which
 * re-checks the moderator role, only transitions a still-pending
 * attachment, and only to 'approved'/'rejected'. Nothing here can widen
 * that: rows are validated strictly before they reach the UI, and the RPC
 * result must echo the exact requested transition before the caller treats
 * it as confirmed.
 */
export const hoopChatAttachmentModerationEnabled =
  process.env.EXPO_PUBLIC_HOOPCHAT_ATTACHMENT_MODERATION_ENABLED === "true"
  && process.env.EXPO_PUBLIC_HOOPCHAT_ATTACHMENTS_ENABLED === "true";

export const MODERATION_QUEUE_LIMIT = 50;

export type PendingAttachment = {
  id: string;
  requestId: string;
  senderId: string;
  body: string;
  createdAt: string;
  attachmentPath: string;
  attachmentMime: string;
  attachmentSizeBytes: number;
  attachmentKind: AttachmentKind;
  attachmentDurationMs: number | null;
  moderationStatus: "pending";
};

export type ModerationDecision = Extract<AttachmentModeration, "approved" | "rejected">;

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/;
const KINDS = ["image", "file", "voice"];
const MIMES = ["image/jpeg", "image/png", "image/webp", "application/pdf", "audio/m4a", "audio/aac", "audio/mpeg"];
function bearerHeader(bearer: string): string {
  if (!/^Bearer \S+$/.test(bearer) || bearer.length > 16391) throw Error("Invalid moderation session.");
  return bearer;
}

/** Strictly validate one untrusted queue row. Throws on any malformation. */
export function parsePendingAttachment(row: unknown): PendingAttachment {
  if (!row || typeof row !== "object" || Array.isArray(row)) throw Error("Invalid moderation queue.");
  const r = row as Record<string, unknown>;
  if (typeof r.id !== "string" || !uuid.test(r.id)
    || typeof r.request_id !== "string" || !uuid.test(r.request_id)
    || typeof r.sender_id !== "string" || !uuid.test(r.sender_id)
    || typeof r.body !== "string" || r.body.length > 4000
    || typeof r.created_at !== "string" || !timestamp.test(r.created_at) || !Number.isFinite(Date.parse(r.created_at))
    || typeof r.attachment_path !== "string" || r.attachment_path.length === 0
    || !r.attachment_path.startsWith(`${r.request_id}/`)
    || typeof r.attachment_mime !== "string" || !MIMES.includes(r.attachment_mime)
    || !KINDS.includes(r.attachment_kind as string)
    || typeof r.attachment_size_bytes !== "number" || !Number.isInteger(r.attachment_size_bytes)
    || r.attachment_size_bytes < 1 || r.attachment_size_bytes > 26_214_400
    || !(r.attachment_duration_ms === null
      || (typeof r.attachment_duration_ms === "number" && Number.isInteger(r.attachment_duration_ms)
        && r.attachment_duration_ms >= 1 && r.attachment_duration_ms <= 300_000))
    || (r.attachment_kind === "voice") !== (r.attachment_duration_ms !== null)
    || r.moderation_status !== "pending") {
    throw Error("Invalid moderation queue.");
  }
  return {
    id: r.id, requestId: r.request_id, senderId: r.sender_id, body: r.body, createdAt: r.created_at,
    attachmentPath: r.attachment_path, attachmentMime: r.attachment_mime,
    attachmentSizeBytes: r.attachment_size_bytes, attachmentKind: r.attachment_kind as AttachmentKind,
    attachmentDurationMs: r.attachment_duration_ms as number | null, moderationStatus: "pending",
  };
}

export async function readAttachmentModerationQueue(
  client: SupabaseClient, bearer: string, signal: AbortSignal,
): Promise<PendingAttachment[]> {
  if (!hoopChatAttachmentModerationEnabled) throw Error("Attachment moderation is unavailable in this app version.");
  const header = bearerHeader(bearer);
  if (signal.aborted) throw Error("Moderation queue check expired.");
  const { data, error } = await client.rpc("list_pending_hoopchat_attachments", {
    p_limit: MODERATION_QUEUE_LIMIT,
  }).setHeader("Authorization", header).abortSignal(signal);
  if (signal.aborted) throw Error("Moderation queue check expired.");
  if (error) throw Error("Moderation queue could not be loaded. Try again.");
  if (!Array.isArray(data) || data.length > MODERATION_QUEUE_LIMIT) throw Error("Invalid moderation queue.");
  const seen = new Set<string>();
  return data.map(row => {
    const parsed = parsePendingAttachment(row);
    if (seen.has(parsed.id.toLowerCase())) throw Error("Invalid moderation queue.");
    seen.add(parsed.id.toLowerCase());
    return parsed;
  });
}

/**
 * Apply one decision through the moderator RPC. The decision is only treated
 * as confirmed when the RPC echoes the same message id with exactly the
 * requested terminal status.
 */
export async function moderateAttachment(
  client: SupabaseClient, messageId: string, decision: ModerationDecision,
  bearer: string, signal: AbortSignal,
): Promise<{ id: string; moderationStatus: ModerationDecision }> {
  if (!uuid.test(messageId) || (decision !== "approved" && decision !== "rejected")) {
    throw Error("Invalid moderation action.");
  }
  if (!hoopChatAttachmentModerationEnabled) throw Error("Attachment moderation is unavailable in this app version.");
  const header = bearerHeader(bearer);
  if (signal.aborted) throw Error("Moderation action could not be confirmed.");
  const { data, error } = await client.rpc("moderate_hoopchat_attachment", {
    p_message_id: messageId, p_status: decision,
  }).setHeader("Authorization", header).abortSignal(signal);
  if (signal.aborted) throw Error("Moderation action could not be confirmed.");
  if (error) throw Error("Moderation action could not be confirmed.");
  const rows: unknown = data;
  if(Array.isArray(rows)&&rows.length!==1)throw Error("Moderation action could not be confirmed.");
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (!row || typeof row !== "object" || Array.isArray(row)
    || (row as Record<string, unknown>).id !== messageId
    || (row as Record<string, unknown>).moderation_status !== decision) {
    throw Error("Moderation action could not be confirmed.");
  }
  return { id: messageId, moderationStatus: decision };
}
