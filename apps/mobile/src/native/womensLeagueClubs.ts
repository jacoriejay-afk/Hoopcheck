import type { SupabaseClient } from "@supabase/supabase-js";

export type WomensLeagueClub = {
  id: string;
  name: string;
  city: string | null;
  country: string | null;
  logo_url: string | null;
  logo_bg: string | null;
};

// Old native cache entries omit logo metadata for every subsequent page.
export const womensLeagueClubPageKey = (leagueId: string, offset: number) =>
  `womens-leagues:teams:crest-v2:${leagueId}:${offset}`;

export const womensLeagueClubPage = (client: SupabaseClient, leagueId: string, offset: number) =>
  client.from("womens_teams").select("id,name,city,country,logo_url,logo_bg")
    .eq("league_id", leagueId).eq("active", true).order("name").order("id")
    .range(offset, offset + 40);
