// Native foreground transitions must not replace a member's current screen.
// Cold starts restore only a safe primary destination, without private IDs,
// query parameters or drafts. Auth/deep-link routing remains in RootLayout.
const primaryRoutes = new Set(["/dashboard","/feed","/search","/messages","/account","/reels","/hoopgroups"]);
export const backgroundTimestampKey = (owner: string) => "hoopcheck:last-background:" + owner;
export const isRestorablePrimaryRoute = (route: string | null): route is string => Boolean(route && primaryRoutes.has(route));
export function primaryRouteAfterColdStart(saved: string | null, _backgrounded: string | null, _now: number) {
  return isRestorablePrimaryRoute(saved) ? saved : "/dashboard";
}
export type ForegroundScope = { owner: string | null; pathname: string; routeVersion: number };
export function createForegroundHomeReset() {
  return (_state: string, _now: number, _scope: ForegroundScope) => false;
}
