import { nativeEnvironment } from "../lib/runtimeEnvironment.ts";
import { scopedReadDeadline } from "./scopedReadDeadline.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
export type PlayerCard = { id: string; display_name: string | null; username: string | null; country: string | null; current_country: string | null; current_team: string | null; position: string | null; years_pro: number | null; free_agent: boolean; avatar_url: string | null; player_verified: boolean };
export type PlayerDirectoryFilters = { country?: string | null; verifiedOnly?: boolean };
// Player discovery mirrors the web search page (CF-8 SM-01/SM-03/SM-04):
// a strict @handle uses the username RPC (which excludes fan viewers
// server-side); every other query uses the name page RPC, which matches
// display name, username, country, current country/team and position over
// public, non-suspended player profiles only. Both RPCs return public
// directory-card fields only — no contact, review or pay data.
export function playerDirectoryNameTerm(input: string): string {
  return input.trim().replace(/^@+/, "").replace(/[^\p{L}\p{N} '\-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 100);
}
export async function readPlayerDirectory(client: SupabaseClient, input: string, start = 0, pageSize = 30, filters: PlayerDirectoryFilters = {}, signal?: AbortSignal): Promise<{ data: PlayerCard[] | null; error: unknown }> {
  const raw = input.trim();
  const username = /^@[a-z0-9_]{3,20}$/i.test(raw) ? raw.slice(1).toLowerCase() : null;
  if (raw.startsWith("@") && !username) return { data: [], error: null };
  const name = playerDirectoryNameTerm(raw);
  const country = typeof filters.country === "string" ? filters.country.trim().replace(/\s+/g, " ").slice(0, 120) : "";
  const verifiedOnly = filters.verifiedOnly === true;
  if ((!username && name.length < 2) || !Number.isSafeInteger(start) || start < 0 || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 100) return { data: [], error: null };
  if(nativeEnvironment().review){
    if(start!==0)return {data:[],error:null};
    try{
      const {readReviewDirectory}=await import("./reviewDirectory.ts");
      const {peer}=await readReviewDirectory(client,signal);
      const matches=username?peer.username?.toLowerCase()===username:name.toLocaleLowerCase().split(" ").every(word=>[peer.display_name,peer.username,peer.country].some(value=>value?.toLocaleLowerCase().includes(word)));
      if(!matches||(country&&peer.country!==country)||(verifiedOnly&&peer.player_verified!==true))return {data:[],error:null};
      return {data:[{id:peer.id,display_name:peer.display_name,username:peer.username,country:peer.country,current_country:null,current_team:null,position:null,years_pro:null,free_agent:peer.free_agent===true,avatar_url:null,player_verified:peer.player_verified===true}],error:null};
    }catch(error){return {data:null,error};}
  }
  try {
    const result = await scopedReadDeadline(child => username
      ? client.rpc("search_public_players_by_username", { p_username: username, p_country: country || null, p_limit: pageSize + 1, p_offset: start }).abortSignal(child)
      : client.rpc("search_public_players_page", { p_query: name, p_country: country, p_position: "", p_verified_only: verifiedOnly, p_limit: pageSize + 1, p_offset: start }).abortSignal(child), signal, 15000);
    if (result.error) return { data: null, error: result.error };
    if (!Array.isArray(result.data) || result.data.some(row => !row || typeof row.id !== "string" || !/^[0-9a-f-]{36}$/i.test(row.id))) return { data: null, error: new Error("Player directory returned an invalid response.") };
    const text = (value: unknown, length = 160) => typeof value === "string" ? value.slice(0, length) : null;
    const cards = result.data.slice(0, pageSize + 1).map(row => ({ id: row.id, display_name: text(row.display_name, 100), username: text(row.username, 100), country: text(row.country, 120), current_country: text(row.current_country, 120), current_team: text(row.current_team), position: text(row.position ?? row.player_position, 30), years_pro: Number.isSafeInteger(row.years_pro) && row.years_pro >= 0 ? row.years_pro : null, free_agent: row.free_agent === true, avatar_url: text(row.avatar_url, 2048), player_verified: row.player_verified === true }));
    // The username RPC has no verified parameter; web applies the same
    // verified-only rule to its username exact-match, so filter here too.
    return { data: username && verifiedOnly ? cards.filter(card => card.player_verified) : cards, error: null };
  } catch (error) { return { data: null, error }; }
}
