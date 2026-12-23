import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * WS9-B — DM media (photos / video / voice) for HoopChat direct messages.
 *
 * Free basic messaging includes text, photos and voice; media is NEVER
 * paywalled. Both switches default OFF and are read exactly like the other
 * DM flags in NativeDirectMessages.tsx. While the media switch is off the
 * composer keeps the honest text-only notice and none of this module's send
 * path is reachable from the UI.
 *
 * Transport contract (WS9-A, assumed — see the PR body): files upload to the
 * private bucket `hoop-dm-media` at
 * <conversation_id>/<sender_id>/<attachment_id>/<file>, then the message is
 * created by the RPC public.hoop_dm_send_media(conversation id, client
 * message id for idempotency, body text possibly empty, attachment
 * descriptors). Reads NEVER use a public URL: the client first calls
 * public.hoop_dm_media_access(attachment_id) and only then asks Storage for
 * a short-lived signed URL for the returned private path.
 */
export const dmMediaEnabled =
  process.env.EXPO_PUBLIC_HOOPCHECK_DM_MEDIA_ENABLED === "true";
export const dmMediaVideoEnabled =
  process.env.EXPO_PUBLIC_HOOPCHECK_DM_MEDIA_VIDEO_ENABLED === "true";

export const DM_MEDIA_BUCKET = "hoop-dm-media";
export const DM_MEDIA_SIGNED_URL_TTL_SECONDS = 120;
/** Staged photos are resized so the long edge never exceeds this. */
export const DM_PHOTO_LONG_EDGE = 2048;
/** Rendition (bubble) long edge for photos. */
export const DM_PHOTO_RENDITION_LONG_EDGE = 640;
/** Voice hard cap: 5:00, auto-stop. Warning state starts at 4:30. */
export const VOICE_MAX_SECONDS = 300;
export const VOICE_WARNING_SECONDS = 270;
export const VIDEO_GATE_COPY =
  "Video messages aren't available yet — photos and voice work now";
export const PLAYBACK_RATES = [1, 1.5, 2] as const;

export type DmMediaKind = "photo" | "video" | "voice";

/** Descriptor sent to hoop_dm_send_media (WS9-A contract). */
export type DmMediaDescriptor = {
  kind: DmMediaKind;
  storage_path: string;
  rendition_path: string | null;
  duration_seconds: number | null;
  width: number | null;
  height: number | null;
  size_bytes: number | null;
};

/** A parsed attachment on a received/sent message row. */
export type DmAttachment = DmMediaDescriptor & {
  id: string | null;
  waveform: number[] | null;
};

/** One staged item in the composer. `failed` items stay staged. */
export type DmStagedMedia = {
  id: string;
  kind: DmMediaKind;
  uri: string;
  fileName: string;
  contentType: string;
  width: number | null;
  height: number | null;
  durationSeconds: number | null;
  sizeBytes: number | null;
  renditionUri: string | null;
  waveform: number[] | null;
  state: "staged" | "sending" | "failed";
  error: string | null;
};

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function dmMediaFileName(kind: DmMediaKind, contentType: string): string {
  const ext =
    kind === "voice" ? "m4a"
    : kind === "video" ? "mp4"
    : contentType === "image/png" ? "png"
    : contentType === "image/webp" ? "webp"
    : "jpg";
  return (kind === "photo" ? "photo" : kind) + "." + ext;
}

/** Canonical private object address; every segment is validated. */
export function dmMediaStoragePath(
  conversationId: string, senderId: string, attachmentId: string, fileName: string,
): string {
  if (!uuid.test(conversationId) || !uuid.test(senderId) || !uuid.test(attachmentId)) {
    throw Error("Invalid media address.");
  }
  const safe = fileName.toLowerCase().replace(/[^a-z0-9._-]/g, "");
  if (!safe || safe.includes("..") || safe.startsWith(".") || safe.startsWith("/")) {
    throw Error("Invalid media file name.");
  }
  return conversationId + "/" + senderId + "/" + attachmentId + "/" + safe;
}

/** The rendition lives beside the original, under a fixed name. */
export function dmMediaRenditionPath(storagePath: string): string {
  return storagePath.replace(/[^/]+$/, "rendition.jpg");
}

export type VoiceTiming = {
  elapsedSeconds: number;
  /** True at/after 4:30 — the composer shows the warning state. */
  warning: boolean;
  /** True at/after 5:00 — recording must auto-stop. */
  capped: boolean;
  remainingSeconds: number;
};

export function voiceTiming(elapsedSeconds: number): VoiceTiming {
  const elapsed = Number.isFinite(elapsedSeconds)
    ? Math.max(0, Math.floor(elapsedSeconds)) : 0;
  return {
    elapsedSeconds: elapsed,
    warning: elapsed >= VOICE_WARNING_SECONDS,
    capped: elapsed >= VOICE_MAX_SECONDS,
    remainingSeconds: Math.max(0, VOICE_MAX_SECONDS - elapsed),
  };
}

/** "0:42" / "5:00" / "1:02:03" — used by voice UI and inbox previews. */
export function formatMediaDuration(totalSeconds: number | null | undefined): string {
  const value = typeof totalSeconds === "number" && Number.isFinite(totalSeconds)
    ? Math.max(0, Math.round(totalSeconds)) : 0;
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const seconds = value % 60;
  const ss = String(seconds).padStart(2, "0");
  return hours > 0
    ? hours + ":" + String(minutes).padStart(2, "0") + ":" + ss
    : minutes + ":" + ss;
}

/** Typed one-line label for inbox previews (script §1). */
export function dmMediaPreviewLabel(
  kind: DmMediaKind, durationSeconds?: number | null,
): string {
  if (kind === "photo") return "Photo";
  if (kind === "video") return "Video";
  return "Voice message · " + formatMediaDuration(durationSeconds);
}

const kinds: readonly string[] = ["photo", "video", "voice"];
const optPositive = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null;
const optPath = (v: unknown): string | null =>
  typeof v === "string" && v.length > 0 && v.length <= 600 && !v.includes("..") ? v : null;

/** Defensive parser for one server attachment descriptor; null when unusable. */
export function parseDmAttachment(value: unknown): DmAttachment | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const row = value as Record<string, unknown>;
  if (typeof row.kind !== "string" || !kinds.includes(row.kind)) return null;
  const storagePath = optPath(row.storage_path);
  if (!storagePath) return null;
  const waveform = Array.isArray(row.waveform)
    ? row.waveform.filter(
        (n): n is number => typeof n === "number" && Number.isFinite(n),
      ).slice(0, 128)
    : null;
  return {
    id: typeof row.id === "string" && uuid.test(row.id) ? row.id
      : typeof row.attachment_id === "string" && uuid.test(row.attachment_id)
        ? row.attachment_id : null,
    kind: row.kind as DmMediaKind,
    storage_path: storagePath,
    rendition_path: optPath(row.rendition_path),
    duration_seconds: optPositive(row.duration_seconds),
    width: optPositive(row.width),
    height: optPositive(row.height),
    size_bytes: optPositive(row.size_bytes),
    waveform: waveform && waveform.length ? waveform : null,
  };
}

export function parseDmAttachments(value: unknown): DmAttachment[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(parseDmAttachment)
    .filter((a): a is DmAttachment => a !== null)
    .slice(0, 10);
}

/** Build the exact hoop_dm_send_media argument object (WS9-A contract). */
export function buildSendMediaArgs(input: {
  conversationId: string;
  clientMessageId: string;
  body: string;
  attachments: DmMediaDescriptor[];
}): Record<string, unknown> {
  if (!uuid.test(input.conversationId) || !uuid.test(input.clientMessageId)) {
    throw Error("Conversation unavailable.");
  }
  if (!input.attachments.length) throw Error("Add a photo, video or voice message first.");
  if (Array.from(input.body).length > 2000) throw Error("Enter up to 2,000 characters.");
  return {
    p_conversation_id: input.conversationId,
    p_client_message_id: input.clientMessageId,
    p_body: input.body,
    p_attachments: input.attachments,
  };
}

/** Down-sample real recorder amplitudes (dB or linear) into display bars. */
export function normalizeWaveform(
  samples: readonly number[], barCount = 28,
): number[] {
  const count = Math.max(4, Math.min(64, Math.floor(barCount) || 28));
  if (!samples.length) return Array.from({ length: count }, () => 0.12);
  // Recorder metering arrives in dB (negative); linear samples are 0..1.
  const linear = samples.map((s) => {
    if (!Number.isFinite(s)) return 0;
    return s <= 0 ? Math.max(0, Math.min(1, (s + 60) / 60)) : Math.min(1, s);
  });
  const bars: number[] = [];
  for (let i = 0; i < count; i++) {
    const start = Math.floor((i * linear.length) / count);
    const end = Math.max(start + 1, Math.floor(((i + 1) * linear.length) / count));
    let peak = 0;
    for (let j = start; j < end && j < linear.length; j++) peak = Math.max(peak, linear[j]);
    bars.push(Math.max(0.08, Math.min(1, peak)));
  }
  return bars;
}

export function nextPlaybackRate(current: number): number {
  const index = PLAYBACK_RATES.findIndex((r) => r === current);
  return PLAYBACK_RATES[(index + 1) % PLAYBACK_RATES.length];
}

/**
 * Play-position memory per message id. Module-level on purpose: positions
 * survive leaving and returning to a conversation within the app session.
 */
export function createVoicePlaybackMemory() {
  const positions = new Map<string, number>();
  return {
    get(messageId: string): number { return positions.get(messageId) ?? 0; },
    set(messageId: string, seconds: number) {
      if (Number.isFinite(seconds) && seconds > 0) positions.set(messageId, seconds);
    },
    clear(messageId: string) { positions.delete(messageId); },
  };
}
export const voicePlaybackMemory = createVoicePlaybackMemory();

/** Real amplitude samples captured while recording, keyed by message id. */
export const localVoiceWaveforms = new Map<string, number[]>();

type SignedUrlClient = Pick<SupabaseClient, "rpc" | "storage">;

/**
 * The ONLY media read path: hoop_dm_media_access(attachment_id) decides
 * whether this account may see the attachment and returns its private path;
 * Storage then mints a short-lived signed URL. No public URL is ever
 * constructed (there is deliberately no getPublicUrl call in this module).
 */
export async function resolveDmMediaSignedUrl(
  client: SignedUrlClient,
  attachment: DmAttachment,
  preferRendition = false,
): Promise<string> {
  if (!attachment.id) throw Error("Media is unavailable.");
  const access = await client.rpc("hoop_dm_media_access", {
    p_attachment_id: attachment.id,
  });
  if (access.error) throw Error("Media is unavailable.");
  const data: unknown = access.data;
  const record = data && typeof data === "object" && !Array.isArray(data)
    ? (data as Record<string, unknown>) : null;
  const granted = typeof data === "string" ? data
    : record && typeof record.storage_path === "string" ? record.storage_path
    : record && typeof record.path === "string" ? record.path
    : null;
  if (!granted) throw Error("Media is unavailable.");
  // The access RPC authorizes the attachment; the rendition is the same
  // attachment's sibling object, requested only when the server sent one.
  const path = preferRendition && attachment.rendition_path
    ? attachment.rendition_path : granted;
  const signed = await client.storage
    .from(DM_MEDIA_BUCKET)
    .createSignedUrl(path, DM_MEDIA_SIGNED_URL_TTL_SECONDS);
  if (signed.error || !signed.data?.signedUrl) throw Error("Media is unavailable.");
  return signed.data.signedUrl;
}

/** Upload one staged file to its canonical private path. */
export async function uploadDmMediaFile(
  client: Pick<SupabaseClient, "storage">,
  input: { path: string; bytes: ArrayBuffer; contentType: string },
): Promise<void> {
  const result = await client.storage
    .from(DM_MEDIA_BUCKET)
    .upload(input.path, input.bytes, {
      contentType: input.contentType, upsert: false,
    });
  if (result.error) throw Error("Upload failed. Your media is still staged — tap retry.");
}
