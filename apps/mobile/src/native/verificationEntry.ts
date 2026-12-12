import type { NativeJsonFetch } from "./firstPartyJsonTypes.ts";
import {awaitAbortable} from "./awaitAbortable.ts";
// Only the verified account role is used. This is navigation, not approval.
export const verificationWebsite = "https://hoopcheck.online/verification";
export function canOpenVerification(role: unknown): boolean {
  return role === "player" || role === "coach";
}

export const verificationStatusEndpoint = "https://hoopcheck.online/api/verification/identity";
const statusLabels = {
  not_started: "Not started",
  requires_input: "Action required",
  processing: "Processing",
  verified: "Identity verified",
  canceled: "Canceled",
} as const;
export type VerificationStatus = keyof typeof statusLabels;
export function verificationStatusLabel(status: VerificationStatus): string { return statusLabels[status]; }
export function parseVerificationStatus(value: unknown): VerificationStatus {
  if (!value || typeof value !== "object") throw Error("Invalid verification status");
  const row = value as Record<string, unknown>;
  if (typeof row.status !== "string" || !Object.prototype.hasOwnProperty.call(statusLabels, row.status) || row.verified !== (row.status === "verified")) throw Error("Invalid verification status");
  return row.status as VerificationStatus;
}
// Explicit status synchronization only. The existing server checks session ownership
// and provider metadata before persisting status. Never create a new session here.
export async function checkVerificationStatus(token: string, signal: AbortSignal, request: NativeJsonFetch = fetch): Promise<VerificationStatus> {
  if (!token || token.length > 16384 || /\s/.test(token) || signal.aborted) throw Error("Verification check canceled");
  const response = await awaitAbortable(() => request(verificationStatusEndpoint, { method: "GET", headers: { Authorization: "Bearer " + token }, cache: "no-store", redirect: "error", signal }), signal, "Verification check canceled");
  if (signal.aborted || !response.ok || response.redirected || response.url !== verificationStatusEndpoint) throw Error("Verification status unavailable");
  const result = parseVerificationStatus(await awaitAbortable(() => response.json(), signal, "Verification check canceled"));
  if (signal.aborted) throw Error("Verification check canceled");
  return result;
}
