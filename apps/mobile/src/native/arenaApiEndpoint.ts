type ArenaApiRoute =
  | "arena-checkin"
  | "arena-club-status"
  | "arena-personal-checkin"
  | "arena-personal-privacy"
  | "arena-self-checkin"
  | "arena-self-privacy";

export function arenaApiEndpoint(route: ArenaApiRoute, origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL?.trim() || "https://hoopcheck.online") {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.username || url.password || url.port || url.pathname !== "/" || url.search || url.hash) {
    throw Error("Attendance service configuration is invalid.");
  }
  url.pathname = "/api/native2/" + route;
  return url.href;
}
