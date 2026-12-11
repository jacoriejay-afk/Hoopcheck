import type { GroupMembership } from "./scoped-group-membership.mjs";
type Session = { userId: string; token: string };
export const maxScopedVideoBytes: number;
export type ScopedVideoAttempt = { requestId: string; caption: string; byteCount: number; sha256: string };
type VideoSource = Omit<ScopedVideoAttempt, "byteCount"> & {
  membership: GroupMembership;
  origin: string;
  getSession: () => Promise<Session | null>;
  signal: AbortSignal;
  request?: typeof fetch;
};
export function discardScopedGroupVideo(input: VideoSource & { byteCount: number }): Promise<void>;
export function submitScopedGroupVideo(input: VideoSource & {
  bytes: ArrayBuffer;
  upload: (bucket: string, path: string, token: string, bytes: ArrayBuffer, signal: AbortSignal) => Promise<{path: string} | null>;
}): Promise<string>;
