// Native foreground classification, quiet refresh and gated Home return.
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
  // A return past the resume window is a fresh start even when the absence is
  // under the medium tier: quiet listeners (badges, unread) must recompute.
  return Boolean(owner && event.owner === owner && (event.returnedAt - event.leftAt >= RESUME_WINDOW_MS));
}

// The single resume rule (owner spec, Dec 25, 2026): under two minutes in the
// background restores the exact screen; at two minutes or longer the return
// resets to Home from normal routes, as a fresh session start; an actual
// in-progress destructive flow can veto the reset.
export const RESUME_WINDOW_MS = 120_000;
export function createForegroundHomeReset() {
  let background: { since:number; scope:ForegroundScope } | null = null;
  return (state:string, now:number, scope:ForegroundScope) => {
    if (state==="background") background ??= {since:now,scope:{...scope}};
    if (state!=="active") return false;
    const episode=background;
    background=null;
    // No broad route allow-list or params block. Pending intents, authentication
    // and registered unsaved/in-flight workflow guards still take priority.
    return Boolean(episode&&Number.isFinite(episode.since)&&Number.isFinite(now)&&episode.since>=0&&
      now-episode.since>=RESUME_WINDOW_MS&&sameForegroundScope(episode.scope,scope));
  };
}
// Only active unsaved/in-flight work which cannot safely be persisted can
// suspend an automatic Home reset. These tokens are never stored on disk.
const homeResetSuspensions=new Set<object>();
export function suspendForegroundHomeReset(){
  const key={};homeResetSuspensions.add(key);return ()=>{homeResetSuspensions.delete(key);};
}
export function foregroundHomeResetSuspended(){return homeResetSuspensions.size>0;}

// Native restoration can deliver an active event before the navigation container
// has registered its routes. Keep a single cancellable reconciliation through
// that window, never letting a later link, identity, or user navigation be reset.
type ForegroundReconciliation = {
  schedule: (run: () => void) => () => void;
  retry: (run: () => void) => () => void;
  current: () => boolean;
  wantsReset: () => boolean;
  navigationReady: () => boolean;
  reset: () => void;
  refresh: () => void;
};
export function scheduleForegroundReconciliation(steps: ForegroundReconciliation, maxRetries = 40) {
  let finished = false, retries = 0;
  let cancelPending: (() => void) | undefined;
  const run = () => {
    if (finished || !steps.current()) { finished = true; return; }
    if (steps.wantsReset()) {
      if (!steps.navigationReady()) {
        if (retries++ < maxRetries) { cancelPending = steps.retry(run); return; }
        // Never leave refresh waiting forever on an unavailable navigator.
      } else {
        steps.reset();
      }
    }
    finished = true;
    steps.refresh();
  };
  cancelPending = steps.schedule(run);
  return () => { finished = true; cancelPending?.(); };
}
