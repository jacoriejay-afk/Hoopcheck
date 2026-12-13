import type { SupabaseClient } from "@supabase/supabase-js";
import { sameAuthSessionToken } from "../../../../lib/auth/mfa-core.ts";
import { canBrowsePlayers, type PlayerViewer } from "./playerProfiles.ts";
import { awaitAbortable } from "./awaitAbortable.ts";

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export class CareerConnectionRequired extends Error {}
export type CareerStop = { id: string; team_name: string; league_name: string | null; country: string; seasons: string; position: string | null; is_public: boolean };
const optionalText = (value: unknown, max: number) => typeof value === "string" ? value.trim().slice(0, max) || null : null;

/** Reads only the existing career candidate; peer records must be public.
 * These are player-reported history, not verified roster or game statistics. */
export function projectCareerStops(input: unknown, own: boolean): CareerStop[] {
  if (!Array.isArray(input)) throw Error("Invalid career response");
  const result: CareerStop[] = [];
  const seen = new Set<string>();
  for (const row of input) {
    if (!row || typeof row !== "object" || typeof row.id !== "string" || !uuid.test(row.id) || seen.has(row.id.toLowerCase())) continue;
    if (typeof row.is_public !== "boolean" || (!own && row.is_public !== true)) continue;
    const team = optionalText(row.team_name, 160);
    const country = optionalText(row.country, 100);
    const seasons = optionalText(row.seasons, 80);
    if (!team || !country || !seasons) continue;
    seen.add(row.id.toLowerCase());
    result.push({ id: row.id, team_name: team, country, seasons, league_name: optionalText(row.league_name, 160), position: optionalText(row.position, 40), is_public: row.is_public });
    if (result.length === 100) break;
  }
  return result;
}
export async function readVisibleCareer(client: SupabaseClient, playerId: string, viewer: PlayerViewer, signal: AbortSignal) {
  if (!uuid.test(playerId) || !uuid.test(viewer.id) || !canBrowsePlayers(viewer.accountType) || signal.aborted) throw Error("Career access unavailable");
  const own = playerId === viewer.id && viewer.accountType === "player";
  const run = <T,>(task: () => PromiseLike<T>) => awaitAbortable(task, signal, "Career read cancelled");
  const before = await run(() => client.auth.getSession());
  const session = before.data.session;
  if (before.error || session?.user.id !== viewer.id || typeof session.access_token !== "string" || !session.access_token || session.access_token.length > 16384 || /\s/.test(session.access_token) || signal.aborted) throw Error("Session changed");
  const header = "Bearer " + session.access_token;
  const checkSession = async () => {
    const after = await run(() => client.auth.getSession());
    if (after.error || signal.aborted || after.data.session?.user.id !== viewer.id || !sameAuthSessionToken(session.access_token, after.data.session.access_token)) throw Error("Career access unavailable");
  };
  const peer = !own && viewer.accountType === "player";
  const checkConnection = async () => {
    const access = await run(() => client.from("player_contact_requests").select("id").eq("player_id", playerId).eq("requester_id", viewer.id).eq("status", "accepted").setHeader("Authorization", header).abortSignal(signal).maybeSingle());
    if (access.error || signal.aborted) throw Error("Career access unavailable");
    if (access.data === null) throw new CareerConnectionRequired("Connect with this player to view their career history.");
    if (typeof access.data?.id !== "string" || !uuid.test(access.data.id)) throw Error("Career access unavailable");
    return access.data.id;
  };
  const connection = peer ? await checkConnection() : null;
  if (peer) await checkSession();
  // Read one extra row only to distinguish exactly 100 stops from a partial page.
  const result = await run(() => {
    let query = client.from("player_career_stops").select("id,player_id,team_name,league_name,country,seasons,position,is_public").eq("player_id", playerId);
    if (!own) query = query.eq("is_public", true);
    return query.order("stop_order").order("created_at").order("id").limit(101).setHeader("Authorization", header).abortSignal(signal);
  });
  if (result.error || signal.aborted || !Array.isArray(result.data) || result.data.length > 101 || result.data.some(row => !row || row.player_id !== playerId)) throw Error("Career access unavailable");
  // A connection can be withdrawn while the career query is in flight.
  if (peer && await checkConnection() !== connection) throw Error("Career access unavailable");
  await checkSession();
  return { rows: projectCareerStops(result.data.slice(0, 100), own), limited: result.data.length > 100 };
}
