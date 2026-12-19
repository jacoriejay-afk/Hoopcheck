// Native automatic navigation is optional and never rehydrates sensitive routes.
const primaryRoutes = new Set(["/dashboard","/feed","/search","/messages","/account","/reels","/hoopgroups"]);
const passiveRoutes = new Set(["/feed","/fan-feed","/search","/reels","/hoopgroups","/account","/notifications","/fan-live","/settings","/teams","/womens","/leagues","/players","/coaches","/connections"]);
const passiveDetail = /^\/(?:teams|womens|players|coaches|leagues)\/[A-Za-z0-9_-]{1,100}$/;
export const backgroundTimestampKey = (owner: string) => "hoopcheck:last-background:" + owner;
export const isRestorablePrimaryRoute = (route: string | null): route is string => Boolean(route && primaryRoutes.has(route));
const homeResetAfterMs = 30_000;
function expired(since:number, now:number) {
  return Number.isFinite(since) && Number.isFinite(now) && since >= 0 && now - since >= homeResetAfterMs;
}
export function primaryRouteAfterColdStart(saved: string | null, backgrounded: string | null, now: number) {
  if (backgrounded && /^\d{1,16}$/.test(backgrounded) && expired(Number(backgrounded), now)) return "/dashboard";
  return isRestorablePrimaryRoute(saved) ? saved : "/dashboard";
}
export type ForegroundScope = { owner: string | null; pathname: string; routeVersion: number; blocked?: boolean };
function canReset(scope:ForegroundScope) {
  return Boolean(scope.owner && !scope.blocked && (passiveRoutes.has(scope.pathname) || passiveDetail.test(scope.pathname)));
}
export function sameForegroundHomeScope(previous:ForegroundScope,current:ForegroundScope) {
  return canReset(previous) && canReset(current) && previous.owner===current.owner && previous.pathname===current.pathname && previous.routeVersion===current.routeVersion;
}
export function createForegroundHomeReset() {
  let background: { since:number; scope:ForegroundScope } | null = null;
  return (state:string, now:number, scope:ForegroundScope) => {
    if (state==="background") {
      background ??= { since:now, scope };
    } else if (state==="active") {
      const episode=background;
      background=null;
      return Boolean(episode && expired(episode.since,now) && sameForegroundHomeScope(episode.scope,scope));
    }
    return false;
  };
}

const resetSuspensions = new Set<object>();
export function suspendForegroundHomeReset() {
  const key={};
  resetSuspensions.add(key);
  return () => { resetSuspensions.delete(key); };
}
export function foregroundHomeResetSuspended() { return resetSuspensions.size > 0; }
