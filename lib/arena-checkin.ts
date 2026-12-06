// Pure helpers for the Arena Check-in web journey (app/arena-checkin).
// The server keeps venue verification and the consent decision: the page
// only sends the game id, the server-verified venue id and consent=true,
// and never sends a location.

export const ARENA_UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): boolean {
  return typeof value === "string" && ARENA_UUID_PATTERN.test(value);
}

export type ArenaCheckinStatus = "pending" | "verified" | "rejected";

export function parseArenaStatus(value: unknown): ArenaCheckinStatus | null {
  if (value === "pending" || value === "verified" || value === "rejected") return value;
  return null;
}

export function arenaVenueLookupPayload(gameId: string): { action: "venue"; gameId: string } | null {
  const id = gameId.trim();
  if (!isUuid(id)) return null;
  return { action: "venue", gameId: id };
}

export function arenaCheckinPayload(gameId: string, venueId: string, consent: unknown): { action: "checkin"; gameId: string; venueId: string; consent: true } | null {
  const game = gameId.trim();
  const venue = venueId.trim();
  if (!isUuid(game) || !isUuid(venue)) return null;
  if (consent !== true) return null;
  return { action: "checkin", gameId: game, venueId: venue, consent: true };
}
