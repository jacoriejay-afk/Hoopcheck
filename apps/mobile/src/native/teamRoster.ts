import type { SupabaseClient } from "@supabase/supabase-js";
import { canBrowsePlayers, type PlayerViewer } from "./playerProfiles.ts";
import { readWithDeadline } from "./readDeadline.ts";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (value: unknown): value is string => typeof value === "string" && uuid.test(value);
const clean = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) || null : null;
export type RosterSpot = { id: string; title: string; description: string | null; season: string | null; expires_at: string | null };

/** Historical opt-in links, not a claim about a player's current club or free-agent status.
 * All requests use the initiating session; profile research never falls back to private owner data. */
export async function readTeamRoster(client: SupabaseClient, teamId: string, viewer: PlayerViewer, now = new Date(), signal?: AbortSignal) {
  if (!isId(teamId) || !isId(viewer.id) || !canBrowsePlayers(viewer.accountType) || signal?.aborted) throw Error("Roster research is unavailable for this account.");
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener("abort", cancel, { once: true });
  if (signal?.aborted) cancel();
  const timer = setTimeout(cancel, 15000);
  try {
    const before = await readWithDeadline(() => client.auth.getSession());
    const session = before.data.session;
    if (before.error || session?.user.id !== viewer.id || !session.access_token || controller.signal.aborted) throw Error("Verify roster access again.");
    const header = "Bearer " + session.access_token;
    const ensureCurrent = async () => {
      const after = await readWithDeadline(() => client.auth.getSession());
      if (after.error || after.data.session?.user.id !== viewer.id || after.data.session.access_token !== session.access_token || controller.signal.aborted) throw Error("Roster access changed. Please refresh.");
    };
    const [history, opportunities] = await Promise.all([
      client.from("player_career_stops").select("player_id,team_name,seasons,is_public,team_id").eq("team_id", teamId).eq("is_public", true).order("created_at", { ascending: false }).limit(24).setHeader("Authorization", header).abortSignal(controller.signal),
      client.from("team_roster_spots").select("id,title,description,season,expires_at,status,team_id").eq("team_id", teamId).eq("status", "open").or(`expires_at.is.null,expires_at.gt.${now.toISOString()}`).order("created_at", { ascending: false }).limit(20).setHeader("Authorization", header).abortSignal(controller.signal),
    ]);
    await ensureCurrent();
    if (history.error || opportunities.error || !Array.isArray(history.data) || !Array.isArray(opportunities.data)) throw Error("Roster research could not load. Try again.");
    const rows = history.data.slice(0,24).filter(row => row && isId(row.player_id) && row.team_id === teamId && row.is_public === true);
    const ids = [...new Set(rows.map(row => row.player_id as string))].slice(0,12);
    const players: { id: string; name: string; position: string | null; verified: boolean; seasons: string[] }[] = [];
    let partial = false;
    for (let start = 0; start < ids.length; start += 4) {
      await ensureCurrent();
      const batch = await Promise.allSettled(ids.slice(start,start+4).map(async id => {
        const result = await client.rpc("get_public_player_profile", { p_user_id: id }).setHeader("Authorization", header).abortSignal(controller.signal);
        if (result.error || !Array.isArray(result.data)) throw Error("Profile could not be verified.");
        const profile = result.data.find(row => row && row.id === id);
        return profile ? { id, name: clean(profile.display_name,100) || "HoopCheck player", position: clean(profile.player_position,30), verified: profile.player_verified === true, seasons: [...new Set(rows.filter(row => row.player_id === id).map(row => clean(row.seasons,80)).filter((value): value is string => value !== null))] } : null;
      }));
      await ensureCurrent();
      for (const result of batch) {
        if (result.status === "rejected") { partial = true; continue; }
        if (result.value) players.push(result.value);
      }
    }
    const spots: RosterSpot[] = [];
    const seen = new Set<string>();
    // Recheck expiry after profile lookup; an opening that closed while loading is not shown.
    const cutoff = Math.max(now.getTime(), Date.now());
    for (const row of opportunities.data.slice(0,20)) {
      if (!row || !isId(row.id) || seen.has(row.id) || row.team_id !== teamId || row.status !== "open") continue;
      const title = clean(row.title,160);
      if (!title || (row.expires_at !== null && (typeof row.expires_at !== "string" || !Number.isFinite(Date.parse(row.expires_at)) || Date.parse(row.expires_at) <= cutoff))) continue;
      seen.add(row.id);
      spots.push({ id: row.id, title, description: clean(row.description,2000), season: clean(row.season,80), expires_at: row.expires_at });
    }
    await ensureCurrent();
    return { players, spots, partial, limited: history.data.length >= 24 || ids.length >= 12 || opportunities.data.length >= 20 };
  } finally { clearTimeout(timer); signal?.removeEventListener("abort", cancel); }
}
