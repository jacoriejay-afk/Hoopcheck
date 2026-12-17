// Owner-bound, browser-local presentation only. Never use this to authorize billing.
type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Phase = "ready" | "viewing" | "done";
export const signupMembershipCookie = "hoopcheck_signup_membership";
export const signupMembershipCookiePath = "/signup/complete";
export const signupMembershipLifetimeSeconds = 30 * 60;
const maxAge = signupMembershipLifetimeSeconds * 1000;
const accountAge = 7 * 24 * 60 * 60 * 1000;
const validOwner = (id: unknown): id is string =>
  typeof id === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
const key = (id: string) => "hoopcheck:signup-membership:v1:" + id;

export function eligibleSignupReceipt(id: unknown, createdAt: unknown, now = Date.now()): id is string {
  const created = typeof createdAt === "string" ? Date.parse(createdAt) : NaN;
  return validOwner(id) && Number.isFinite(now) && Number.isFinite(created) && created > 0 && created <= now && now - created <= accountAge;
}
function read(storage: StorageLike, id: string, now: number): { phase: Phase; at: number } | null {
  const raw = storage.getItem(key(id));
  const [phase, atText, ...rest] = raw?.split(":") ?? [];
  const at = Number(atText);
  if (rest.length || (phase !== "ready" && phase !== "viewing" && phase !== "done") ||
      !Number.isFinite(at) || at <= 0 || at > now || now - at > maxAge) return null;
  return { phase, at };
}
export function rememberSignupMembership(storage: StorageLike, id: unknown, now = Date.now()) {
  if (!validOwner(id)) return false;
  try {
    const current = read(storage, id, now);
    if (current) return current.phase === "ready";
    storage.setItem(key(id), "ready:" + now);
    return true;
  } catch { return false; }
}
export function startSignupMembership(storage: StorageLike, id: unknown, now = Date.now()) {
  if (!validOwner(id)) return false;
  try {
    const candidate = read(storage, id, now);
    if (candidate?.phase !== "ready") return false;
    storage.setItem(key(id), "viewing:" + candidate.at);
    return true;
  } catch { return false; }
}
export function viewingSignupMembership(storage: StorageLike, id: unknown, now = Date.now()) {
  try { return validOwner(id) && read(storage, id, now)?.phase === "viewing"; } catch { return false; }
}
export function finishSignupMembership(storage: StorageLike, id: unknown, now = Date.now()) {
  if (!validOwner(id)) return;
  try {
    const candidate = read(storage, id, now);
    if (candidate?.phase === "viewing") storage.setItem(key(id), "done:" + candidate.at);
  } catch { /* A storage failure must never prevent continuing setup. */ }
}
