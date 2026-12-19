import { stripeHostedIdentityUrl } from "../../../../lib/auth/stripe-hosted-identity.ts";
import type { NativeJsonFetch } from "./firstPartyJsonTypes.ts";
import {awaitAbortable} from "./awaitAbortable.ts";
// Only the verified account role is used. This is navigation, not approval.
export const verificationWebsite = "https://hoopcheck.online/verification";
export function canOpenVerification(role: unknown): boolean {
  return role === "player" || role === "coach";
}

export const verificationStatusEndpoint = "https://hoopcheck.online/api/verification/identity";
/** Resolve both the status API and the browser handoff from the same configured origin. */
export function verificationTarget(origin:string,path:"/verification"|"/api/verification/identity"){
  const url=new URL(origin);
  if(url.protocol!=="https:"||url.username||url.password||url.port||url.pathname!=="/"||url.search||url.hash)throw Error("Verification service unavailable");
  url.pathname=path;
  return url.href;
}
const statusLabels = {
  not_started: "Not started",
  requires_input: "Action required",
  processing: "Processing",
  verified: "Identity verified",
  canceled: "Canceled",
} as const;
export type VerificationStatus = keyof typeof statusLabels;
export class VerificationStatusUnavailable extends Error {
  readonly status: number;
  constructor(status: number) { super("Verification status unavailable"); this.status = status; }
}
export class HostedIdentityStartUnavailable extends Error {
  readonly status:number;
  constructor(status:number) { super("Unable to start identity verification"); this.status=status; }
}

export function hostedIdentityStartMessage(error:unknown):string {
  if (error instanceof HostedIdentityStartUnavailable) {
    if (error.status === 401) return "Your sign-in could not be confirmed. Sign in again in the app before retrying.";
    if (error.status === 403) return "Verification access could not be confirmed. Check your account or contact Verification help.";
    if (error.status === 409) return "A verification may already be in progress. Check your status here.";
    if (error.status === 503) return "Identity verification is temporarily unavailable in the app. Try again later.";
  }
  return "Unable to start secure identity verification in the app. Try again.";
}

export function verificationStatusLabel(status: VerificationStatus): string { return statusLabels[status]; }
export function parseVerificationStatus(value: unknown): VerificationStatus {
  if (!value || typeof value !== "object") throw Error("Invalid verification status");
  const row = value as Record<string, unknown>;
  if (typeof row.status !== "string" || !Object.prototype.hasOwnProperty.call(statusLabels, row.status) || row.verified !== (row.status === "verified")) throw Error("Invalid verification status");
  return row.status as VerificationStatus;
}
// Explicit status synchronization only. The existing server checks session ownership
// and provider metadata before persisting status. Never create a new session here.
export async function checkVerificationStatus(token: string, signal: AbortSignal, request: NativeJsonFetch = fetch, origin = "https://hoopcheck.online"): Promise<VerificationStatus> {
  if (!token || token.length > 16384 || /\s/.test(token) || signal.aborted) throw Error("Verification check canceled");
  const endpoint=verificationTarget(origin,"/api/verification/identity");
  const response = await awaitAbortable(() => request(endpoint, { method: "GET", headers: { Authorization: "Bearer " + token }, cache: "no-store", redirect: "error", signal }), signal, "Verification check canceled");
  if (signal.aborted || response.redirected || response.url !== endpoint) throw Error("Verification status unavailable");
  if (!response.ok) throw new VerificationStatusUnavailable(response.status);
  const result = parseVerificationStatus(await awaitAbortable(() => response.json(), signal, "Verification check canceled"));
  if (signal.aborted) throw Error("Verification check canceled");
  return result;
}

export type HostedIdentityTicket =
  | { status: "processing" | "verified" }
  | { status: "requires_input"; url: string };

export async function requestHostedIdentityTicket(token: string, signal: AbortSignal, request: NativeJsonFetch, origin: string): Promise<HostedIdentityTicket> {
  if (!token || token.length > 16384 || /\s/.test(token) || signal.aborted) throw Error("Verification canceled");
  const endpoint = verificationTarget(origin, "/api/verification/identity");
  const response = await awaitAbortable(() => request(endpoint, {
    method: "POST", headers: { Authorization: "Bearer " + token, "X-HoopCheck-Identity-Flow": "app-hosted" },
    cache: "no-store", redirect: "error", signal,
  }), signal, "Verification canceled");
  if (response.redirected || response.url !== endpoint || signal.aborted) throw Error("Verification unavailable");
  if (!response.ok) throw new HostedIdentityStartUnavailable(response.status);
  const value: unknown = await awaitAbortable(() => response.json(), signal, "Verification canceled");
  if (!value || typeof value !== "object" || Array.isArray(value) || signal.aborted) throw Error("Verification unavailable");
  const row = value as Record<string, unknown>;
  if (row.status === "processing" || row.status === "verified") {
    if (Object.keys(row).length !== 1) throw Error("Invalid verification status");
    return {status: row.status};
  }
  const url = stripeHostedIdentityUrl(row.url);
  if (row.status !== "requires_input" || !url || Object.keys(row).length !== 2) throw Error("Invalid verification link");
  return {status: row.status, url};
}
