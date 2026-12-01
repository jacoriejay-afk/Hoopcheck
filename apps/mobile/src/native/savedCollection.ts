import type { PublicConnection } from "./connectionPresentation";
export type CollectionKind = "teams" | "players";
/** Strict local route selector. No account identifier or access grant is accepted. */
export function collectionKind(value: unknown): CollectionKind | null {
  return value === "teams" || value === "players" ? value : null;
}
/** Filter only the existing authorized public follow projection. */
export function filterCollection(rows: readonly PublicConnection[], kind: CollectionKind | null): PublicConnection[] {
  if (kind === "teams") return rows.filter(row => row.target_type === "team");
  if (kind === "players") return rows.filter(row => row.target_type === "player" && row.account_type === "player");
  return [...rows];
}
