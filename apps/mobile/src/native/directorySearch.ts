import type { SupabaseClient } from "@supabase/supabase-js";
import { awaitAbortable } from "./awaitAbortable.ts";
export type SearchKind = "teams" | "women" | "leagues" | "womens-leagues" | "players" | "coaches";
export type SearchRow = { id: string; name?: string | null; display_name?: string | null; username?: string | null; country?: string | null; city?: string | null };
export type SearchGroup = { kind: SearchKind; rows: SearchRow[]; failed: boolean; hasMore: boolean };
export const SEARCH_KINDS: SearchKind[] = ["teams", "women", "leagues", "womens-leagues", "players", "coaches"];
export function cleanDirectorySearch(input: string) {
  return input.trim().slice(0, 100).replace(/^@+/, "").replace(/[^\p{L}\p{N}_ '\-]/gu, " ").replace(/\s+/g, " ").trim();
}
export function searchResultPath(kind: SearchKind, id: string): string | null {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return null;
  if (kind === "women") return `/womens/${id}`;
  if (kind === "womens-leagues") return `/womens/leagues/${id}`;
  return `/${kind}/${id}`;
}
const PAGE_SIZE = 6;
const MAX_OFFSET = 5994;
export function exactDirectoryUsername(input: string): string | null {
  return /^@[a-z0-9_]{3,20}$/i.test(input.trim()) ? input.trim().slice(1).toLowerCase() : null;
}
export async function searchDirectory(client: SupabaseClient, input: string, includePlayers = false, offsets: Partial<Record<SearchKind, number>> = {}, signal?: AbortSignal): Promise<SearchGroup[]> {
  const clean = cleanDirectorySearch(input);
  const exact = exactDirectoryUsername(input);
  if (clean.length < 2 || signal?.aborted || (input.trim().startsWith("@") && !exact)) return [];
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) abort();
  const timer = setTimeout(abort, 15000);
  const empty = (kind: SearchKind): SearchGroup => ({kind, rows: [], failed: false, hasMore: false});
  const failure = (kind: SearchKind): SearchGroup => ({...empty(kind), failed: true});
  const requests = SEARCH_KINDS.map(async kind => {
    const table = kind === "women" ? "womens_teams" : kind === "womens-leagues" ? "womens_leagues" : kind;
    const requestedOffset = offsets[kind] ?? 0;
    const offset = Number.isSafeInteger(requestedOffset) && requestedOffset >= 0 && requestedOffset <= MAX_OFFSET ? requestedOffset : 0;
    if (exact && kind !== "players") return empty(kind);
    const searchTerm = clean.replace(/_/g, " ").replace(/\s+/g, " ").trim();
    if (!exact && searchTerm.length < 2) return empty(kind);
    let query;
    if (kind === "players") {
      if (!includePlayers || (exact && offset !== 0)) return empty(kind);
      // Existing public, role- and privacy-filtered RPCs only.
      query = exact
        ? client.rpc("search_public_players_by_username", { p_username: exact, p_country: null, p_limit: 101, p_offset: 0 })
        : client.rpc("search_public_players_page", { p_query: searchTerm, p_country: "", p_position: "", p_verified_only: false, p_limit: PAGE_SIZE + 1, p_offset: offset });
    } else {
      query = client.from(table).select("id,name,country").eq("active", true);
      if (kind === "teams" || kind === "leagues") query = query.eq("basketball_type", "mens");
      const fields = kind === "teams" || kind === "women" ? ["name", "country", "city", "league_name"] : kind === "coaches" ? ["name", "country", "city"] : kind === "leagues" ? ["name", "country", "level"] : ["name", "country"];
      query = query.or(fields.map(field => field + ".ilike.%" + searchTerm + "%").join(",")).order("name").order("id").range(offset, offset + PAGE_SIZE);
    }
    const result = await awaitAbortable(() => query.abortSignal(controller.signal), controller.signal, "Directory search canceled");
    if (result.error || !Array.isArray(result.data)) return failure(kind);
    const rows = result.data.filter((row): row is SearchRow => Boolean(row && typeof row.id === "string" && searchResultPath(kind, row.id)));
    if (exact) return {...empty(kind), rows: rows.filter(row => typeof row.username === "string" && row.username.toLowerCase() === exact).slice(0, 1)};
    return {kind, rows: rows.slice(0, PAGE_SIZE), failed: false, hasMore: result.data.length > PAGE_SIZE && offset < MAX_OFFSET};
  });
  let settled: PromiseSettledResult<SearchGroup>[];
  try { settled = await Promise.allSettled(requests); } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); }
  if (signal?.aborted) return [];
  return settled.map((result, index) => result.status === "fulfilled" ? result.value : failure(SEARCH_KINDS[index]));
}
