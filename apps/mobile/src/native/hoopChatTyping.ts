/**
 * SP-4 HoopChat typing indicators — pure state machine.
 *
 * Transport is Supabase Realtime broadcast on the existing conversation
 * channel (`native-hoopchat:<requestId>` native, `courtside-thread-*` web):
 * event "typing", payload { userId }. Typing state is ephemeral by design:
 * nothing is written to the database, a sender re-broadcasts at most once
 * per THROTTLE_MS while typing, and a receiver expires a peer's indicator
 * EXPIRY_MS after the last event. This module owns the timing/validation;
 * screens own the channel.
 */
export const TYPING_THROTTLE_MS = 2_000;
export const TYPING_EXPIRY_MS = 4_000;
export const TYPING_EVENT = "typing";

const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type TypingPayload = { userId: string };

/** Validate an untrusted broadcast payload. Returns null when malformed. */
export function parseTypingPayload(value: unknown): TypingPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const userId = (value as { userId?: unknown }).userId;
  if (typeof userId !== "string" || !uuid.test(userId)) return null;
  if (Object.keys(value).length !== 1) return null;
  return { userId };
}

export function buildTypingPayload(userId: string): TypingPayload {
  if (!uuid.test(userId)) throw Error("Invalid typing identity.");
  return { userId };
}

export type TypingController = {
  /** Call on every local keystroke; returns true when a broadcast is due. */
  noteKeystroke: (now: number) => boolean;
  /**
   * UI entry point: noteKeystroke with the wall clock. The impure clock
   * read lives in this module so component render scope stays pure
   * (react-hooks/purity); tests keep using the explicit-clock form.
   */
  noteKeystrokeNow: () => boolean;
  /** Call when the local draft is sent or cleared; re-arms the throttle. */
  noteStopped: () => void;
  /** Record a validated remote typing event. Own events are ignored. */
  noteRemote: (payload: TypingPayload, now: number) => void;
  /** User ids (excluding self) whose indicator is live at `now`. */
  typingPeers: (now: number) => string[];
  /** Forget a peer (thread switch, sign-out, block). */
  forget: (userId?: string) => void;
};

export function createTypingController(selfId: string): TypingController {
  if (!uuid.test(selfId)) throw Error("Invalid typing identity.");
  let lastSentAt = Number.NEGATIVE_INFINITY;
  const remote = new Map<string, number>();
  function noteKeystroke(now: number): boolean {
    if (!Number.isFinite(now)) return false;
    if (now - lastSentAt < TYPING_THROTTLE_MS) return false;
    lastSentAt = now;
    return true;
  }
  return {
    noteKeystroke,
    noteKeystrokeNow: () => noteKeystroke(Date.now()),
    noteStopped() {
      lastSentAt = Number.NEGATIVE_INFINITY;
    },
    noteRemote(payload: TypingPayload, now: number) {
      if (!payload || payload.userId === selfId || !Number.isFinite(now)) return;
      remote.set(payload.userId, now);
    },
    typingPeers(now: number) {
      const live: string[] = [];
      for (const [userId, at] of remote) {
        if (now - at < TYPING_EXPIRY_MS) live.push(userId);
        else remote.delete(userId);
      }
      return live.sort();
    },
    forget(userId?: string) {
      if (userId === undefined) remote.clear();
      else remote.delete(userId);
    },
  };
}
