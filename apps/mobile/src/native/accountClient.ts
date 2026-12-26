import { acceptReviewClubScope, readReviewSession, type ReviewClubScope, type ReviewContext } from "../../../../lib/auth/apple-review-context.ts";
import {awaitAbortable} from "./awaitAbortable.ts";
import {sameAuthSessionToken} from "../../../../lib/auth/mfa-core.ts";
export class NativeAccountEndpointUnavailable extends Error {
  constructor() { super("Account service is not available on this server. Try again later."); this.name = "NativeAccountEndpointUnavailable"; }
}
export class NativeAccountEndpointError extends Error {
  readonly code: string;
  readonly reference?: string;
  constructor(code: string, reference?: string) {
    super(`${({
      AUTH_REQUIRED: "Your sign-in session is missing. Sign in again.",
      AUTH_INVALID: "HoopCheck could not validate this sign-in session. Please sign in again.",
      SESSION_EXPIRED: "Your sign-in session has expired. Sign in again.",
      ACCOUNT_PROFILE_MISSING: "Your account setup is incomplete. Contact HoopCheck support if this is unexpected.",
      ACCOUNT_PROFILE_UNAVAILABLE: "HoopCheck could not load your profile. Try again shortly.",
      ACCOUNT_ENTITLEMENTS_UNAVAILABLE: "HoopCheck could not load your membership details. Try again shortly.",
      ACCOUNT_ROLE_UNAVAILABLE: "HoopCheck could not verify your account permissions. Try again shortly.",
      ACCOUNT_SERVICE_UNAVAILABLE: "HoopCheck account services are temporarily unavailable. Try again shortly.",
    } as Record<string,string>)[code] || "Your account could not be verified. Try again or sign in again."}${reference ? ` (Reference: ${reference})` : ""}`);
    this.name = "NativeAccountEndpointError";
    this.code = code;
    this.reference = reference;
  }
}
export type NativeAccount = {
  user: { id: string; displayName: string; accountType: string };
  tier: "free" | "pro" | "premium";
  hasPaidMembership: boolean;
  workspaces?: { owner: boolean; ambassador: boolean };
  reviewClub?: ReviewClubScope;
  features: { canWriteReviews?: boolean; canReadHoopFeed: boolean; canWriteHoopFeed: boolean; canUseLiveGameHub: boolean; canUseLiveGameChat: boolean; canSwitchBasketballSide: boolean; canUseFanGroups: boolean };
};
// Session ownership is stable across Supabase access-token refreshes. Never use
// access-token equality as an account-identity check after an async request.
export function sessionBelongsToAccount(session: { user?: { id?: string } } | null | undefined, owner: string): boolean {
  return Boolean(session && session.user?.id === owner);
}

export type BootstrapStage = "initial-session" | "refresh-session" | "final-session" | "request-config" | "transport" | "response-origin" | "endpoint-status" | "response-json" | "response-contract";
export type RecordBootstrapStage = (stage: BootstrapStage) => void;

type BootstrapSession = { access_token: string; user: { id: string } };
type BootstrapSessionRead = { data: { session: BootstrapSession | null }; error: unknown };
// Exercise the complete bootstrap/session sequence independently of React. The
// hook supplies its abortable, deadline-bound reads; tests can simulate refresh.
export async function loadNativeAccountForSession(
  owner: string,
  signal: AbortSignal,
  getSession: () => Promise<BootstrapSessionRead>,
  refreshSession: () => Promise<BootstrapSessionRead>,
  request: (token: string) => Promise<NativeAccount>,
  recordStage?: RecordBootstrapStage,
): Promise<NativeAccount> {
  recordStage?.("initial-session");
  const initial = await getSession();
  const initialSession = initial.data.session;
  if (initial.error || !initialSession || initialSession.user.id !== owner || !initialSession.access_token) {
    throw new Error("Missing session");
  }
  if (signal.aborted) throw new Error("Account verification timed out");

  let result: NativeAccount;
  try {
    result = await request(initialSession.access_token);
  } catch (failure) {
    // A 401 from bootstrap may mean the stored access token expired before the
    // mobile SDK completed its own refresh. Refresh once, only for this exact
    // server error, and never retry with a different account or the same token.
    if (!(failure instanceof NativeAccountEndpointError) || failure.code !== "SESSION_EXPIRED") {
      throw failure;
    }
    if (signal.aborted) throw new Error("Account verification timed out");

    recordStage?.("refresh-session");
    let refreshed: BootstrapSessionRead;
    try {
      // Supabase may already have rotated the token while the request was
      // in flight. Check ownership before attempting any refresh.
      const current = await getSession();
      const active = current.data.session;
      if (signal.aborted || current.error || active?.user.id !== owner ||
          !sameAuthSessionToken(initialSession.access_token, active.access_token)) throw failure;
      refreshed = active.access_token === initialSession.access_token ? await refreshSession() : current;
    } catch {
      throw failure;
    }
    const refreshedSession = refreshed.data.session;
    if (signal.aborted) throw new Error("Account verification timed out");
    if (refreshed.error || !refreshedSession
      || !sessionBelongsToAccount(refreshedSession, owner)
      || !refreshedSession.access_token
      || !sameAuthSessionToken(initialSession.access_token, refreshedSession.access_token)
      || refreshedSession.access_token === initialSession.access_token) {
      throw failure;
    }
    // Exactly one retry. A second 401 is surfaced; this cannot loop or sign out.
    result = await request(refreshedSession.access_token);
  }

  recordStage?.("final-session");
  const latest = await getSession();
  if (signal.aborted || latest.error
    || latest.data.session?.user.id !== owner
    || !sameAuthSessionToken(initialSession.access_token, latest.data.session.access_token)
    || result.user.id !== owner) {
    throw new Error("Account session changed");
  }
  return result;
}

export function parseNativeAccount(input: unknown): NativeAccount {
  if (!input || typeof input !== "object") throw new Error("Invalid account response");
  const data = input as Record<string, unknown>;
  const user = data.user as Record<string, unknown> | null;
  const rights = data.entitlements as Record<string, unknown> | null;
  if (!user || !rights || typeof user.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(user.id) || typeof user.accountType !== "string" || !["free", "pro", "premium"].includes(String(rights.tier)) || typeof rights.hasPaidMembership !== "boolean") throw new Error("Invalid account response");
  const features = {} as NativeAccount["features"];
  for (const key of ["canReadHoopFeed", "canWriteHoopFeed", "canUseLiveGameHub", "canUseLiveGameChat", "canSwitchBasketballSide", "canUseFanGroups"] as const) {
    if (typeof rights[key] !== "boolean") throw new Error("Invalid account permissions");
    features[key] = rights[key];
  }
  // Optional on older backends. Never infer write access from role or price alone.
  if (rights.canWriteReviews === true && user.accountType === "player" && rights.hasPaidMembership && (rights.tier === "pro" || rights.tier === "premium")) features.canWriteReviews = true;
  const workspace = data.workspaces as Record<string, unknown> | undefined;
  const workspaces = { owner: workspace?.owner === true, ambassador: workspace?.ambassador === true };
  return { workspaces, user: { id: user.id, displayName: typeof user.displayName === "string" ? user.displayName.slice(0, 200) : "", accountType: user.accountType }, tier: rights.tier as NativeAccount["tier"], hasPaidMembership: rights.hasPaidMembership, features };
}
// These categories are diagnostic only. They never authorize a response or
// expose a response URL, request URL, credentials, or response body.
export type ResponseOriginFailure = "cancelled" | "redirected" | "invalid-url" | "scheme-mismatch" | "credentials-present" | "host-mismatch" | "port-mismatch" | "path-mismatch" | "query-mismatch" | "fragment-mismatch" | "serialization-mismatch";

function responseOriginFailure(expected: URL, response: Pick<Response, "redirected" | "url">, signal?: AbortSignal): ResponseOriginFailure | undefined {
  if (signal?.aborted) return "cancelled";
  if (response.redirected) return "redirected";
  // Keep the original response acceptance condition exactly unchanged.
  if (!response.url || response.url === expected.toString()) return undefined;
  try {
    const actual = new URL(response.url);
    if (actual.protocol !== expected.protocol) return "scheme-mismatch";
    if (actual.username || actual.password) return "credentials-present";
    if (actual.hostname !== expected.hostname) return "host-mismatch";
    if (actual.port !== expected.port) return "port-mismatch";
    if (actual.pathname !== expected.pathname) return "path-mismatch";
    if (actual.search !== expected.search) return "query-mismatch";
    if (actual.hash !== expected.hash) return "fragment-mismatch";
    return "serialization-mismatch";
  } catch {
    return "invalid-url";
  }
}

// The bootstrap only uses this small standard response surface. Keep the
// transport injectable for tests and use Expo's explicit native fetch in the app.
export type AccountFetch = (url: string, init: {
  headers: Record<string, string>;
  cache: "no-store";
  redirect: "error";
  signal?: AbortSignal;
}) => Promise<Pick<Response, "ok" | "status" | "url" | "redirected" | "json">>;

export async function requestNativeAccount(origin: string, token: string, signal?: AbortSignal, request: AccountFetch = fetch, recordStage?: RecordBootstrapStage, recordReference?: (reference: string) => void, recordOriginFailure?: (reason: ResponseOriginFailure) => void, reviewContext?: ReviewContext | null) {
  recordStage?.("request-config");
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/" || !token || token.length > 8192 || /\s/.test(token)) throw new Error("Invalid account request");
  if(reviewContext && url.origin!==reviewContext.api)throw new Error("Invalid isolated account request");
  const reviewAnchor=reviewContext?readReviewSession(reviewContext,token):null;
  url.pathname = "/api/mobile/bootstrap";
  const load = () => request(url.toString(), { headers: { Authorization: `Bearer ${token}`, "Cache-Control": "no-store" }, cache: "no-store", redirect: "error", signal });
  recordStage?.("transport");
  const response = signal ? await awaitAbortable(load, signal, "Account response could not be verified") : await load();
  recordStage?.("response-origin");
  const originFailure = responseOriginFailure(url, response, signal);
  if (originFailure || (reviewContext && response.url!==url.toString())) {
    recordOriginFailure?.(originFailure ?? "serialization-mismatch");
    throw new Error("Account response could not be verified");
  }
  recordStage?.("endpoint-status");
  if (response.status === 404) throw new NativeAccountEndpointUnavailable();
  if (!response.ok) {
    let payload: Record<string, unknown> = {};
    try {
      const value: unknown = signal
        ? await awaitAbortable(() => response.json(), signal, "Account response could not be verified")
        : await response.json();
      if (value && typeof value === "object") payload = value as Record<string, unknown>;
    } catch { /* Keep the generic safe fallback. */ }
    if (signal?.aborted) throw new Error("Account response could not be verified");
    const declaredCode = typeof payload.code === "string" ? payload.code : undefined;
    const code = declaredCode === "SESSION_EXPIRED" && response.status !== 401
      ? "ACCOUNT_SERVICE_UNAVAILABLE" : declaredCode ?? (response.status === 401 ? "AUTH_INVALID" : "ACCOUNT_SERVICE_UNAVAILABLE");
    const reference = typeof payload.reference === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(payload.reference) ? payload.reference : undefined;
    if (reference) recordReference?.(reference);
    throw new NativeAccountEndpointError(code, reference);
  }
  recordStage?.("response-json");
  const payload = signal ? await awaitAbortable(() => response.json(), signal, "Account response could not be verified") : await response.json();
  recordStage?.("response-contract");
  const result = parseNativeAccount(payload);
  if (reviewContext && reviewAnchor) {
    if(result.user.id!==reviewAnchor.owner)throw new Error("Review account changed.");
    const scope=(payload as Record<string,unknown>).reviewClub;
    if(scope!==undefined) {
      if(result.user.accountType!=="player")throw new Error("Invalid review account response");
      result.reviewClub=acceptReviewClubScope(reviewContext,reviewAnchor,scope);
    }
  }
  if (signal?.aborted) throw new Error("Account verification timed out");
  return result;
}

// Only allowlisted runtime metadata may appear in a support screenshot.
export function accountDiagnosticSummary(input: {
  reference: unknown; stage: unknown; securityPhase: unknown; offline: unknown; timedOut: unknown;
  iosBuild: unknown; updateId: unknown; runtimeVersion: unknown; embedded: unknown; emergency: unknown; originFailure?: unknown;
}): string {
  const safe = (value: unknown, pattern: RegExp) => typeof value === "string" && pattern.test(value) ? value : "unknown";
  const flag = (value: unknown) => value === true ? "yes" : value === false ? "no" : "unknown";
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const stage = safe(input.stage, /^(startup-security|initial-session|refresh-session|final-session|request-config|transport|response-origin|endpoint-status|response-json|response-contract)$/);
  const phase = safe(input.securityPhase, /^(loading|ready|challenge|error)$/);
  return [
    "Support reference: " + safe(input.reference, uuid),
    "Stage: " + stage + " / MFA: " + phase,
    ...(stage === "response-origin" ? ["Origin reason: " + safe(input.originFailure, /^(cancelled|redirected|invalid-url|scheme-mismatch|credentials-present|host-mismatch|port-mismatch|path-mismatch|query-mismatch|fragment-mismatch|serialization-mismatch)$/)] : []),
    "iOS build: " + safe(input.iosBuild, /^\d{1,10}$/),
    "Update: " + safe(input.updateId, uuid),
    "Runtime: " + safe(input.runtimeVersion, /^[a-f0-9]{40}$/i),
    "Embedded: " + flag(input.embedded) + " / Emergency: " + flag(input.emergency),
    "Offline: " + flag(input.offline) + " / Timeout: " + flag(input.timedOut),
  ].join("\n");
}
