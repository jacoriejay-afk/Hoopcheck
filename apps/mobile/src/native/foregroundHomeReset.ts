// A true native background trip, not an inactive interruption (Face ID,
// permission prompts, Control Center, or a purchase sheet), drives this policy.
const resumeResetMs = 30_000;
export const backgroundTimestampKey = (owner: string) => "hoopcheck:last-background:" + owner;

export function primaryRouteAfterColdStart(saved: string | null, backgrounded: string | null, now: number) {
  const timestamp = backgrounded && /^\d{1,16}$/.test(backgrounded) ? Number(backgrounded) : null;
  const awayLongEnough = timestamp !== null && Number.isSafeInteger(timestamp) && timestamp > 0 && now - timestamp >= resumeResetMs;
  return saved === "/feed" && !awayLongEnough ? "/feed" : "/dashboard";
}
const memberAreas = new Set(["dashboard","team-hub","fan-live","notifications","messages","feed-welcome","hoopgroups","feed","fan-feed","reels","account","search","teams","womens","leagues","players","player-market","coaches","settings","membership","pre-sign","connections","hoopworld"]);
export type ForegroundScope = { owner: string | null; pathname: string; routeVersion: number };
export function createForegroundHomeReset() {
  let left: (ForegroundScope & { at: number }) | null = null;
  return (state: string, now: number, scope: ForegroundScope) => {
    if (state === "background") {
      left ??= { ...scope, at: now };
      return false;
    }
    if (state !== "active") return false;
    const previous = left;
    left = null;
    if (!previous || !scope.owner || scope.owner !== previous.owner || !Number.isFinite(now) || !Number.isFinite(previous.at)) return false;
    if (now - previous.at < resumeResetMs || scope.pathname !== previous.pathname || scope.routeVersion !== previous.routeVersion) return false;
    return scope.pathname !== "/dashboard" && memberAreas.has(scope.pathname.split("/")[1] ?? "");
  };
}
