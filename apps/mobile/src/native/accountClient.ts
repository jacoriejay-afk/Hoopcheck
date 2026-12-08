import {awaitAbortable} from "./awaitAbortable.ts";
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
  features: { canReadHoopFeed: boolean; canWriteHoopFeed: boolean; canUseLiveGameHub: boolean; canUseLiveGameChat: boolean; canSwitchBasketballSide: boolean; canUseFanGroups: boolean };
};
// Session ownership is stable across Supabase access-token refreshes. Never use
// access-token equality as an account-identity check after an async request.
export function sessionBelongsToAccount(session: { user?: { id?: string } } | null | undefined, owner: string): boolean {
  return Boolean(session && session.user?.id === owner);
}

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
): Promise<NativeAccount> {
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

    let refreshed: BootstrapSessionRead;
    try {
      refreshed = await refreshSession();
    } catch {
      throw failure;
    }
    const refreshedSession = refreshed.data.session;
    if (signal.aborted) throw new Error("Account verification timed out");
    if (refreshed.error || !refreshedSession
      || !sessionBelongsToAccount(refreshedSession, owner)
      || !refreshedSession.access_token
      || refreshedSession.access_token === initialSession.access_token) {
      throw failure;
    }
    // Exactly one retry. A second 401 is surfaced; this cannot loop or sign out.
    result = await request(refreshedSession.access_token);
  }

  const latest = await getSession();
  if (signal.aborted || latest.error
    || !sessionBelongsToAccount(latest.data.session, owner)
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
  const workspace = data.workspaces as Record<string, unknown> | undefined;
  const workspaces = { owner: workspace?.owner === true, ambassador: workspace?.ambassador === true };
  return { workspaces, user: { id: user.id, displayName: typeof user.displayName === "string" ? user.displayName.slice(0, 200) : "", accountType: user.accountType }, tier: rights.tier as NativeAccount["tier"], hasPaidMembership: rights.hasPaidMembership, features };
}
export async function requestNativeAccount(origin: string, token: string, signal?: AbortSignal, request: typeof fetch = fetch) {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash || url.pathname !== "/" || !token || token.length > 8192 || /\s/.test(token)) throw new Error("Invalid account request");
  url.pathname = "/api/mobile/bootstrap";
  const load = () => request(url.toString(), { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", redirect: "error", signal });
  const response = signal ? await awaitAbortable(load, signal, "Account response could not be verified") : await load();
  if (signal?.aborted || response.redirected || (response.url && response.url !== url.toString())) throw new Error("Account response could not be verified");
  if (response.status === 404) throw new NativeAccountEndpointUnavailable();
  if (!response.ok) {
    let payload: Record<string, unknown> = {};
    try { payload = await response.json() as Record<string, unknown>; } catch { /* Keep the generic safe fallback. */ }
    const code = typeof payload.code === "string" ? payload.code : response.status === 401 ? "AUTH_INVALID" : "ACCOUNT_SERVICE_UNAVAILABLE";
    const reference = typeof payload.reference === "string" && /^[0-9a-f-]{36}$/i.test(payload.reference) ? payload.reference : undefined;
    throw new NativeAccountEndpointError(code, reference);
  }
  const payload = signal ? await awaitAbortable(() => response.json(), signal, "Account response could not be verified") : await response.json();
  const result = parseNativeAccount(payload);
  if (signal?.aborted) throw new Error("Account verification timed out");
  return result;
}
