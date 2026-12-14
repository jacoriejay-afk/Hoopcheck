/**
 * SP-4 HoopChat typing indicators — pure state machine.
 *
 * Transport is Supabase Realtime private broadcast on a shared, dedicated
 * topic. Joining requires server-side membership authorization; never fall
 * back to a public channel. Typing state is ephemeral by design:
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

/** A separate topic from persisted message changes. The case is canonical on both clients. */
export function privateChatTypingTopic(threadId: string): string | null {
  return uuid.test(threadId) ? "hoopchat:typing:" + threadId.toLowerCase() : null;
}

type TypingTimer = ReturnType<typeof setTimeout>;

/** Render only the known peer's signal; remove expired and stale indicators automatically. */
export function createPeerTypingIndicator(peerId: string, visible: (typing: boolean) => void, clock = {
  schedule: (callback: () => void, delay: number) => setTimeout(callback, delay),
  cancel: (timer: TypingTimer) => clearTimeout(timer),
}) {
  if (!uuid.test(peerId)) throw Error("Invalid typing peer.");
  let timer: TypingTimer | null = null;
  let generation = 0;
  function clear() {
    generation++;
    if (timer !== null) clock.cancel(timer);
    timer = null;
    visible(false);
  }
  return {
    receive(value: unknown) {
      const payload = parseTypingPayload(value);
      if (payload?.userId.toLowerCase() !== peerId.toLowerCase()) return;
      if (timer !== null) clock.cancel(timer);
      const rev = ++generation;
      visible(true);
      timer = clock.schedule(() => {
        if (rev !== generation) return;
        timer = null;
        visible(false);
      }, TYPING_EXPIRY_MS);
    },
    clear,
  };
}
