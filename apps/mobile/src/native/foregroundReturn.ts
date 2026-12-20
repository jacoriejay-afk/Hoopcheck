// Native foreground timing and safe browsing-only return policy.
export const FOREGROUND_RETURN_EVENT = "hoopcheck:foreground-return";
export const SHORT_FOREGROUND_ABSENCE_MS = 5 * 60 * 1000;
export const LONG_FOREGROUND_ABSENCE_MS = 4 * 60 * 60 * 1000;
const authRoutes = /^\/(?:sign-in|sign-up|forgot-password|reset-password|choose-username|auth)(?:\/|$)/;
export type ForegroundScope = { owner: string | null; pathname: string; routeVersion: number; blocked?: boolean };
export type ForegroundReturn = { owner: string; window: "short" | "medium" | "long"; leftAt: number; returnedAt: number; newDay: boolean };
export function classifyForegroundAbsence(leftAt: number, returnedAt: number): Pick<ForegroundReturn, "window" | "newDay"> | null {
  if (!Number.isFinite(leftAt) || !Number.isFinite(returnedAt) || leftAt < 0 || returnedAt < leftAt) return null;
  const left = new Date(leftAt), returned = new Date(returnedAt);
  if (!Number.isFinite(left.getTime()) || !Number.isFinite(returned.getTime())) return null;
  const newDay = left.getFullYear() !== returned.getFullYear() || left.getMonth() !== returned.getMonth() || left.getDate() !== returned.getDate();
  const absence = returnedAt - leftAt;
  return { window: newDay || absence > LONG_FOREGROUND_ABSENCE_MS ? "long" : absence <= SHORT_FOREGROUND_ABSENCE_MS ? "short" : "medium", newDay };
}

export function sameForegroundScope(previous: ForegroundScope, current: ForegroundScope) {
  return Boolean(previous.owner && !previous.blocked && !current.blocked &&
    previous.pathname !== "/" && !authRoutes.test(previous.pathname) &&
    previous.owner === current.owner && previous.pathname === current.pathname && previous.routeVersion === current.routeVersion);
}

export function createForegroundReturn() {
  let absence: { at: number; scope: ForegroundScope; sawBackground: boolean } | null = null;
  return (state: string, now: number, scope: ForegroundScope): ForegroundReturn | null => {
    if (state === "inactive" || state === "background") {
      // iOS can become inactive without leaving the app. Start counting at
      // the first lost foreground, but require a real background transition.
      absence ??= { at: now, scope: { ...scope }, sawBackground: false };
      if (state === "background") absence.sawBackground = true;
      return null;
    }
    if (state !== "active") return null;
    const episode = absence;
    absence = null;
    if (!episode?.sawBackground || !scope.owner || !sameForegroundScope(episode.scope, scope)) return null;
    const tier = classifyForegroundAbsence(episode.at, now);
    return tier ? { owner: scope.owner, ...tier, leftAt: episode.at, returnedAt: now } : null;
  };
}

export function shouldRefreshOnForeground(event: ForegroundReturn, owner: string | null) {
  return Boolean(owner && event.owner === owner && (event.window === "medium" || event.window === "long"));
}

export const HOME_AFTER_ABSENCE_MS = 30_000;
// Exact directory routes only: details, feeds, composer, camera, chat,
// memberships, settings, account and security flows keep their in-progress UI.
const homeReturnRoutes = new Set(["/search", "/teams", "/players", "/coaches", "/leagues", "/womens"]);
export function shouldReturnHomeOnForeground(event: ForegroundReturn, scope: ForegroundScope) {
  return Boolean(scope.owner && event.owner === scope.owner && !scope.blocked &&
    homeReturnRoutes.has(scope.pathname) &&
    classifyForegroundAbsence(event.leftAt, event.returnedAt) &&
    event.returnedAt - event.leftAt >= HOME_AFTER_ABSENCE_MS);
}
