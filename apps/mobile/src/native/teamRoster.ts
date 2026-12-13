import {awaitAbortable} from "./awaitAbortable.ts";
import { sameAuthSessionToken } from "../../../../lib/auth/mfa-core.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { canBrowsePlayers, type PlayerViewer } from "./playerProfiles.ts";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (value: unknown): value is string => typeof value === "string" && uuid.test(value);
const clean = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) || null : null;
export type RosterSpot = { id: string; title: string; description: string | null; season: string | null; expires_at: string | null };

// Only a known schema-availability failure may be isolated from the other
// independently gated read. Authorization errors and malformed results fail closed.
function unavailableRosterSchema(error: unknown): boolean {
  return !!error && typeof error === "object" && "code" in error &&
    ["42P01", "42703", "PGRST204", "PGRST205"].includes(String(error.code));
}

function bounded<T>(request:()=>PromiseLike<T>,signal:AbortSignal):Promise<T>{
  return awaitAbortable(request,signal,"Roster research cancelled. Try again.");
}
/** Historical opt-in links, not a claim about a player's current club or free-agent status.
 * All requests use the initiating session; profile research never falls back to private owner data. */
export async function readTeamRoster(client: SupabaseClient, teamId: string, viewer: PlayerViewer, now = new Date(), signal?: AbortSignal, includeOpportunities = true, includeHistory = true) {
  if ((!includeOpportunities && !includeHistory) || !isId(teamId) || !isId(viewer.id) || !canBrowsePlayers(viewer.accountType) || !Number.isFinite(now.getTime()) || signal?.aborted) throw Error("Roster research is unavailable for this account.");
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) cancel();
  const timer = setTimeout(cancel, 15000);
  try {
    const before = await bounded(() => client.auth.getSession(), controller.signal);
    const session = before.data.session;
    if (before.error || session?.user.id !== viewer.id || !session.access_token || session.access_token.length>8192 || /\s/.test(session.access_token) || controller.signal.aborted) throw Error("Verify roster access again.");
    const header = "Bearer " + session.access_token;
    const ensureCurrent = async () => {
      const after = await bounded(() => client.auth.getSession(), controller.signal);
      if (after.error || after.data.session?.user.id !== viewer.id || !sameAuthSessionToken(session.access_token, after.data.session.access_token) || controller.signal.aborted) throw Error("Roster access changed. Please refresh.");
    };
    const [history, opportunities] = await bounded(() => Promise.all([
      includeHistory ? client.from("player_career_stops").select("player_id,team_name,seasons,is_public,team_id").eq("team_id", teamId).eq("is_public", true).order("created_at", { ascending: false }).limit(24).setHeader("Authorization", header).abortSignal(controller.signal) : Promise.resolve({data: [], error: null}),
      includeOpportunities ? client.from("team_roster_spots").select("id,title,description,season,expires_at,status,team_id").eq("team_id", teamId).eq("status", "open").or(`expires_at.is.null,expires_at.gt.${now.toISOString()}`).order("created_at", { ascending: false }).limit(20).setHeader("Authorization", header).abortSignal(controller.signal) : Promise.resolve({data: [], error: null}),
    ]), controller.signal);
    await ensureCurrent();
    const historyUnavailable = includeHistory && unavailableRosterSchema(history.error);
    const opportunitiesUnavailable = includeOpportunities && unavailableRosterSchema(opportunities.error);
    if ((history.error && !historyUnavailable) || (opportunities.error && !opportunitiesUnavailable) ||
        (!historyUnavailable && (!Array.isArray(history.data) || history.data.length > 24)) ||
        (!opportunitiesUnavailable && (!Array.isArray(opportunities.data) || opportunities.data.length > 20)) ||
        ((!includeHistory || historyUnavailable) && (!includeOpportunities || opportunitiesUnavailable))) {
      throw Error("Roster research could not load. Try again.");
    }
    // Never consume any data accompanying a failed response.
    const historyRows = !historyUnavailable && Array.isArray(history.data) ? history.data : [];
    const opportunityRows = !opportunitiesUnavailable && Array.isArray(opportunities.data) ? opportunities.data : [];
    const rows = historyRows.slice(0,24).filter(row => row && isId(row.player_id) && row.team_id === teamId && row.is_public === true);
    const ids = [...new Set(rows.map(row => row.player_id as string))].slice(0,12);
    const players: { id: string; name: string; position: string | null; verified: boolean; seasons: string[] }[] = [];
    let partial = rows.length !== historyRows.length;
    for (let start = 0; start < ids.length; start += 4) {
      await ensureCurrent();
      const batch = await bounded(() => Promise.allSettled(ids.slice(start,start+4).map(async id => {
        const result = await client.rpc("get_public_player_profile", { p_user_id: id }).setHeader("Authorization", header).abortSignal(controller.signal);
        if (result.error || !Array.isArray(result.data) || result.data.length > 1) throw Error("Profile could not be verified.");
        const profile = result.data[0];
        if (result.data.length && (!profile || profile.id !== id)) throw Error("Unexpected player profile.");
        return profile ? { id, name: clean(profile.display_name,100) || "HoopCheck player", position: clean(profile.player_position,30), verified: profile.player_verified === true, seasons: [...new Set(rows.filter(row => row.player_id === id).map(row => clean(row.seasons,80)).filter((value): value is string => value !== null))] } : null;
      })), controller.signal);
      await ensureCurrent();
      for (const result of batch) {
        if (result.status === "rejected") { partial = true; continue; }
        if (result.value) players.push(result.value);
      }
    }
    const spots: RosterSpot[] = [];
    const seen = new Set<string>();
    let opportunitiesPartial = false;
    // Recheck expiry after profile lookup; an opening that closed while loading is not shown.
    const cutoff = Math.max(now.getTime(), Date.now());
    for (const row of opportunityRows.slice(0,20)) {
      if (!row || !isId(row.id) || seen.has(row.id) || row.team_id !== teamId || row.status !== "open") {opportunitiesPartial=true;continue;}
      const title = clean(row.title,160);
      if (!title || title.length<3 || row.title.length>160 ||
          !(row.description===null||typeof row.description==="string"&&row.description.length<=2000) ||
          !(row.season===null||typeof row.season==="string"&&row.season.length<=80) ||
          (row.expires_at !== null && (typeof row.expires_at !== "string" || !Number.isFinite(Date.parse(row.expires_at)) || Date.parse(row.expires_at) <= cutoff))) {opportunitiesPartial=true;continue;}
      seen.add(row.id);
      spots.push({ id: row.id, title, description: clean(row.description,2000), season: clean(row.season,80), expires_at: row.expires_at });
    }
    await ensureCurrent();
    return { players, spots, historyAvailable: includeHistory && !historyUnavailable, opportunitiesAvailable: includeOpportunities && !opportunitiesUnavailable, historyUnavailable, opportunitiesUnavailable, opportunitiesPartial, partial, limited: historyRows.length >= 24 || ids.length >= 12 || opportunityRows.length >= 20 };
  } finally { clearTimeout(timer); signal?.removeEventListener("abort", cancel); controller.abort(); }
}
