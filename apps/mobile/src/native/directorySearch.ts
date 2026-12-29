import type { SupabaseClient } from "@supabase/supabase-js";
import { nativeEnvironment } from "../lib/runtimeEnvironment.ts";
import { awaitAbortable } from "./awaitAbortable.ts";
import { rankSearch } from "../../../../lib/directory/search-relevance.ts";
import { directoryNameFilter } from "../../../../lib/directory/name-search.ts";
export type SearchKind = "teams" | "women" | "leagues" | "womens-leagues" | "players" | "coaches";
export type SearchRow = { id: string; name?: string | null; display_name?: string | null; username?: string | null; country?: string | null; current_country?: string | null; city?: string | null; player_verified?: boolean | null; logo_url?: string | null };
export type DirectorySearchFilters = { country?: string | null; verifiedOnly?: boolean };
export function cleanDirectoryCountry(value: unknown): string {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, 120) : "";
}
export type SearchGroup = { kind: SearchKind; rows: SearchRow[]; failed: boolean; hasMore: boolean };
export const SEARCH_KINDS: SearchKind[] = ["teams", "women", "leagues", "womens-leagues", "players", "coaches"];
export function cleanDirectorySearch(input: string) {
  return input.normalize("NFC").trim().slice(0, 100).replace(/^@+/, "").replace(/[^\p{L}\p{N}_ '\-]/gu, " ").replace(/\s+/g, " ").trim();
}
export function searchResultPath(kind: SearchKind, id: string): string | null {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id)) return null;
  if (kind === "women") return `/womens/${id}`;
  if (kind === "womens-leagues") return `/womens/leagues/${id}`;
  return `/${kind}/${id}`;
}
export const DIRECTORY_SEARCH_PAGE_SIZE = 6;
const PAGE_SIZE = DIRECTORY_SEARCH_PAGE_SIZE;
const MAX_OFFSET = 5994;
export function exactDirectoryUsername(input: string): string | null {
  return /^@[a-z0-9_]{3,20}$/i.test(input.trim()) ? input.trim().slice(1).toLowerCase() : null;
}
export async function searchDirectory(client: SupabaseClient, input: string, includePlayers = false, offsets: Partial<Record<SearchKind, number>> = {}, signal?: AbortSignal, filters: DirectorySearchFilters = {}, selectedKind: SearchKind | "all" = "all"): Promise<SearchGroup[]> {
  const clean = cleanDirectorySearch(input);
  const exact = exactDirectoryUsername(input);
  const country = cleanDirectoryCountry(filters.country);
  const verifiedOnly = filters.verifiedOnly === true;
  if (clean.length < 2 || signal?.aborted || (input.trim().startsWith("@") && !exact)) return [];
  if (nativeEnvironment().review) {
    const empty=(kind:SearchKind):SearchGroup=>({kind,rows:[],failed:false,hasMore:false});
    try {
      const {readReviewDirectory}=await import("./reviewDirectory.ts");
      const {club,peer}=await readReviewDirectory(client,signal);
      if(signal?.aborted)return [];
      const matches=(values:(string|null)[])=>clean.toLocaleLowerCase().split(" ").every(word=>values.some(value=>value?.toLocaleLowerCase().includes(word)));
      return SEARCH_KINDS.map(kind=>{
        if ((selectedKind!=="all"&&selectedKind!==kind)||(offsets[kind]??0)!==0)return empty(kind);
        if(kind==="teams"&&!exact&&(!country||club.country===country)&&matches([club.name,club.country,club.city,club.league_name]))return {...empty(kind),rows:[club]};
        if(kind==="players"&&includePlayers&&(!country||peer.country===country)&&(!verifiedOnly||peer.player_verified===true)&&
          (exact?peer.username?.toLowerCase()===exact:matches([peer.display_name,peer.username,peer.country])))return {...empty(kind),rows:[peer]};
        return empty(kind);
      });
    }catch{return signal?.aborted?[]:SEARCH_KINDS.map(kind=>({...empty(kind),failed:true}));}
  }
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
    if (selectedKind !== "all" && selectedKind !== kind) return empty(kind);
    if (exact && kind !== "players") return empty(kind);
    const searchTerm = clean.replace(/_/g, " ").replace(/\s+/g, " ").trim();
    if (!exact && searchTerm.length < 2) return empty(kind);
    let query;
    if (kind === "players") {
      if (!includePlayers || (exact && offset !== 0)) return empty(kind);
      // Existing public, role- and privacy-filtered RPCs only. Country and
      // verified-only filters mirror the web search page (CF-8 SM-03/SM-04):
      // the page RPC takes "" for no country, the username RPC takes null,
      // and verified-only is also enforced on the exact-match row, as on web.
      query = exact
        ? client.rpc("search_public_players_by_username", { p_username: exact, p_country: country || null, p_limit: 101, p_offset: 0 })
        : client.rpc("search_public_players_page", { p_query: searchTerm, p_country: country, p_position: "", p_verified_only: verifiedOnly, p_limit: PAGE_SIZE + 1, p_offset: offset });
    } else {
      query = client.from(table).select(kind === "coaches" ? "id,name,country" : "id,name,country,logo_url").eq("active", true);
      if (kind === "teams" || kind === "leagues") query = query.eq("basketball_type", "mens");
      const fields = kind === "teams" || kind === "women" ? ["name", "country", "city", "league_name"] : kind === "coaches" ? ["name", "country", "city"] : (kind === "leagues" || kind === "womens-leagues") ? ["name", "country", "level"] : ["name", "country"];
      query = query.or(directoryNameFilter(searchTerm, fields, kind === "teams" ? "mens" : kind === "women" ? "womens" : undefined, country));
      if (country) query = query.eq("country", country);
      query = query.order("name").order("id").range(offset, offset + PAGE_SIZE);
    }
    const result = await awaitAbortable(() => query.abortSignal(controller.signal), controller.signal, "Directory search canceled");
    if (result.error || !Array.isArray(result.data)) return failure(kind);
    const rows = result.data.filter((row): row is SearchRow => Boolean(row && typeof row.id === "string" && searchResultPath(kind, row.id)));
    if (exact) return {...empty(kind), rows: rows.filter(row => typeof row.username === "string" && row.username.toLowerCase() === exact && (!verifiedOnly || row.player_verified === true)).slice(0, 1)};
    return {kind, rows: rankSearch(rows.slice(0, PAGE_SIZE),searchTerm,row=>({primary:[row.name??"",row.display_name??"",row.username??""],secondary:[row.country??"",row.current_country??"",row.city??""]})), failed: false, hasMore: result.data.length > PAGE_SIZE && offset < MAX_OFFSET};
  });
  let settled: PromiseSettledResult<SearchGroup>[];
  try { settled = await Promise.allSettled(requests); } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); }
  if (signal?.aborted) return [];
  return settled.map((result, index) => result.status === "fulfilled" ? result.value : failure(SEARCH_KINDS[index]));
}
// Country filter options come from the same source the web search page uses
// (search_directory_overview, CF-8 SM-03). Fails closed: any error, abort or
// malformed payload yields an empty list and the filter simply stays unset.
export async function readSearchCountries(client: SupabaseClient, signal?: AbortSignal): Promise<string[]> {
  if (signal?.aborted) return [];
  if(nativeEnvironment().review){
    try{
      const {readReviewDirectory}=await import("./reviewDirectory.ts");
      const {club,peer}=await readReviewDirectory(client,signal);
      return [...new Set([cleanDirectoryCountry(club.country),cleanDirectoryCountry(peer.country)].filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    }catch{return [];}
  }
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener("abort", abort, { once: true });
  if (signal?.aborted) abort();
  const timer = setTimeout(abort, 15000);
  try {
    const result = await awaitAbortable(() => client.rpc("search_directory_overview").abortSignal(controller.signal), controller.signal, "Directory overview canceled");
    if (result.error || !result.data || typeof result.data !== "object") return [];
    const list = (result.data as { countries?: unknown }).countries;
    if (!Array.isArray(list)) return [];
    const names = list.map(item => cleanDirectoryCountry((item as { country?: unknown } | null)?.country)).filter(name => name.length > 0);
    return [...new Set(names)].sort((a, b) => a.localeCompare(b));
  } catch { return []; } finally { clearTimeout(timer); signal?.removeEventListener("abort", abort); }
}
