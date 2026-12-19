import type { SupabaseClient } from "@supabase/supabase-js";

export type ArenaTeamArea = { country: string; area: string };
export type ArenaDirectoryTeam = { id: string; name: string; city: string | null; country: string; women: boolean };
export const ARENA_TEAM_LIMIT = 8;
const labels = /^[\p{L}\p{M}\p{N} .,'’()&\p{Pd}]+$/u;
const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export function parseArenaTeamArea(countryInput: string, areaInput: string): ArenaTeamArea | null {
  const clean = (value: string) => value.normalize("NFC").trim().replace(/ +/g, " ");
  const country = clean(countryInput), area = clean(areaInput);
  if (country.length < 2 || country.length > 80 || !labels.test(country) || !/\p{L}/u.test(country)) return null;
  if (area && (area.length < 2 || area.length > 80 || !labels.test(area) || !/\p{L}/u.test(area))) return null;
  return { country, area };
}

export async function readArenaDirectoryTeams(client: SupabaseClient, country: string, area: string, signal: AbortSignal): Promise<ArenaDirectoryTeam[]> {
  const filter = parseArenaTeamArea(country, area);
  if (!filter || signal.aborted) throw Error("Team search unavailable");
  const find = async (women: boolean) => {
    let query = client.from(women ? "womens_teams" : "teams").select("id,name,city,country")
      .eq("active", true).ilike("country", filter.country);
    if (!women) query = query.eq("basketball_type", "mens");
    if (filter.area) query = query.ilike("city", `%${filter.area}%`);
    const { data, error } = await query.order("name", { ascending: true }).order("id", { ascending: true })
      .limit(ARENA_TEAM_LIMIT).abortSignal(signal);
    if (error || !Array.isArray(data) || data.length > ARENA_TEAM_LIMIT || signal.aborted) throw Error("Team search unavailable");
    return data.flatMap((row): ArenaDirectoryTeam[] => {
      if (!row || typeof row.id !== "string" || !idPattern.test(row.id) || typeof row.name !== "string" || !row.name.trim()
        || row.name.length > 250 || typeof row.country !== "string" || !row.country.trim() || row.country.length > 200
        || (row.city !== null && (typeof row.city !== "string" || row.city.length > 200))) return [];
      return [{ id: row.id, name: row.name, city: row.city, country: row.country, women }];
    });
  };
  const [men, women] = await Promise.all([find(false), find(true)]);
  return [...men, ...women].sort((a, b) => a.name.localeCompare(b.name) || Number(a.women) - Number(b.women) || a.id.localeCompare(b.id));
}

export function arenaDirectoryTeamHref(team: Pick<ArenaDirectoryTeam, "id" | "women">) {
  if (!idPattern.test(team.id)) return undefined;
  return `/${team.women ? "womens" : "teams"}/${team.id}` as const;
}
