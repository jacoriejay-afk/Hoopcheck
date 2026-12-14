// Source-only host contract. Nothing here registers or enables a native extension.
export type PublicSharePath = "/teams" | "/womens" | "/leagues";
export type ShareHostState = Readonly<{
  enabled: boolean;
  owner: string | null;
  // In-memory verified session generation; must change on sign-out/re-auth.
  session: string | null;
  ready: boolean;
  unlocked: boolean;
  mfaVerified: boolean;
  foreground: boolean;
}>;
const lifetime = 600_000;
export function publicSharePath(value: unknown): PublicSharePath | null {
  return value === "/teams" || value === "/womens" || value === "/leagues" ? value : null;
}
function allowed(s: ShareHostState) {
  return s.enabled === true && typeof s.owner === "string" && s.owner.length > 0 &&
    typeof s.session === "string" && s.session.length > 0 && s.ready === true &&
    s.unlocked === true && s.mfaVerified === true && s.foreground === true;
}
export function createShareHost() {
  let state: ShareHostState | null = null;
  let revision = 0;
  let busy = false;
  let preview: { path: PublicSharePath; expiresAt: number } | null = null;
  return {
    // Host calls synchronously on every auth/lock/lifecycle transition. A change
    // invalidates in-flight receipts and previews; the host must also discard
    // native pending files on sign-out/account switch before enabling a new scope.
    update(next: ShareHostState) {
      const changed = !state || (Object.keys(next) as (keyof ShareHostState)[]).some(k => state?.[k] !== next[k]);
      if (changed) { revision++; preview = null; }
      state = { ...next };
    },
    async receive(take: () => Promise<unknown>, now: () => number = Date.now): Promise<PublicSharePath | null> {
      if (!state || !allowed(state) || busy || preview) return null;
      const captured = revision;
      busy = true;
      try {
        const raw = await take();
        if (captured !== revision || !state || !allowed(state) || !raw || typeof raw !== "object") return null;
        const receipt = raw as { path?: unknown; createdAt?: unknown };
        const path = publicSharePath(receipt.path);
        const time = now();
        if (!path || typeof receipt.createdAt !== "number" || !Number.isFinite(receipt.createdAt) ||
            !Number.isFinite(time) || receipt.createdAt > time || time - receipt.createdAt >= lifetime) return null;
        preview = { path, expiresAt: receipt.createdAt + lifetime };
        return path;
      } catch { return null; }
      finally { busy = false; }
    },
    // Caller may navigate only on a direct, explicit confirmation. One use.
    confirm(now = Date.now()): PublicSharePath | null {
      const item = preview;
      preview = null;
      return state && allowed(state) && item && Number.isFinite(now) &&
        now >= item.expiresAt - lifetime && now < item.expiresAt ? item.path : null;
    },
    discard() { revision++; preview = null; },
  };
}
