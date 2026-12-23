import {fixtureScheduleState} from "../../../../lib/game-schedule/index.ts";
import type { NativeJsonFetch } from "./firstPartyJsonTypes.ts";
import { awaitAbortable } from "./awaitAbortable.ts";
import { sameAuthSessionToken } from "../../../../lib/auth/mfa-core.ts";
import { readWithDeadline } from "./readDeadline.ts";
import { upcomingEntityGames, type ScheduleScope } from "./entitySchedule.ts";
import type { SupabaseClient } from "@supabase/supabase-js";
import { GAME_FUTURE_WINDOW_MS, GAME_PAST_WINDOW_MS } from "./gameFreshness.ts";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type LiveGame = {
  id: string; team_id: string; opponent_team_id: string | null; opponent_name: string;
  status: string; home_score: number | null; away_score: number | null;
  started_at: string | null; ends_at: string | null; scheduled_at: string | null;
  league_name: string | null; country: string | null; period_label: string | null; score_updated_at?: string | null;
  score_source?: string | null; provider_source?: string | null;
};
export type GameTeam = { id: string; name: string; logo_url?: string | null; logo_bg?: string | null };
export type ChatMessage = { id: string; body: string; created_at: string; user_id: string };
export type ChatControl = { target_user_id: string; is_blocked: boolean; is_muted: boolean };
export type Prediction = { my_pick: string | null; locked: boolean; total_picks: number; results: { winner_team_id: string; winner_percent: number; correct_picks: number; total_picks: number } | null };
const fields = "id,team_id,opponent_team_id,opponent_name,status,home_score,away_score,started_at,ends_at,scheduled_at,league_name,country,period_label";
function deadline(parent?:AbortSignal) {
  const controller = new AbortController();
  const abort=()=>controller.abort();
  if(parent?.aborted)abort();
  else parent?.addEventListener("abort",abort,{once:true});
  const timer = setTimeout(abort, 15000);
  return { signal: controller.signal, clear: () => {clearTimeout(timer);parent?.removeEventListener("abort",abort);} };
}
function validId(value: string) { if (!uuid.test(value)) throw new Error("Invalid game request"); }
export async function readBasketballSide(client: SupabaseClient, userId: string, signal?:AbortSignal) {
  const timer = deadline(signal);
  try {
    validId(userId);
    const bearer=await gameSessionBearer(client,userId,timer.signal);
    const result = await client.from("profiles").select("preferred_basketball_side").eq("id", userId).setHeader("Authorization",bearer).abortSignal(timer.signal).maybeSingle();
    if (result.error || !result.data || timer.signal.aborted) throw new Error("Game preferences could not load.");
    await gameSessionBearer(client,userId,timer.signal,bearer);
    const side=result.data.preferred_basketball_side;
    if(side!==null&&side!=="mens"&&side!=="womens")throw Error("Game preference could not be verified.");
    return side === "womens" ? "womens" as const : "mens" as const;
  } finally { timer.clear(); }
}
export async function saveBasketballSide(client: SupabaseClient, userId: string, side: "mens" | "womens") {
  const timer = deadline();
  try {
    validId(userId);
    if (!["mens", "womens"].includes(side)) throw new Error("Invalid basketball side.");
    const bearer=await gameSessionBearer(client,userId,timer.signal);
    const result = await client.from("profiles").update({ preferred_basketball_side: side }).eq("id", userId).select("preferred_basketball_side").setHeader("Authorization",bearer).abortSignal(timer.signal).single();
    if (result.error || result.data?.preferred_basketball_side !== side || timer.signal.aborted) throw new Error("Basketball preference could not be saved.");
    await gameSessionBearer(client,userId,timer.signal,bearer);
  } finally { timer.clear(); }
}
function validGameBearer(value:unknown):value is string { return typeof value==="string"&&value.length>0&&value.length<=16384&&!/\s/.test(value); }
function api(origin: string) {
  const url = new URL(origin);
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) throw new Error("Invalid game API origin");
  url.pathname = "/api/game-predictions";
  return url;
}
export async function readLiveGames(client: SupabaseClient, side: "mens" | "womens", predictionOnly: { origin: string; token: string } | null = null, now = new Date(), request: NativeJsonFetch = fetch, schedule?: ScheduleScope, fixtureView: boolean | "past" = false, signal?:AbortSignal) {
  const timer = deadline(signal);
  try {
    // Query the useful window in PostgREST BEFORE the 500-row cap. A full
    // week of old finals otherwise crowds out today and upcoming games.
    const since = new Date(now.getTime() - GAME_PAST_WINDOW_MS).toISOString();
    const until = new Date(now.getTime() + GAME_FUTURE_WINDOW_MS).toISOString();
    let games: LiveGame[];
    if (predictionOnly) {
      if (!validGameBearer(predictionOnly.token)) throw new Error("Sign in again to view games.");
      const url = api(predictionOnly.origin); url.searchParams.set("mode", "games");
      const response = await awaitAbortable(()=>request(url.toString(), { headers: { Authorization: `Bearer ${predictionOnly.token}` }, cache: "no-store", redirect: "error", signal: timer.signal }), timer.signal, "Games could not load.");
      const data = await awaitAbortable(()=>response.json(), timer.signal, "Games could not load.");
      if (timer.signal.aborted || !response.ok || !data || !Array.isArray(data.games) || data.games.length > 500) throw new Error("Games could not load.");
      games = data.games;
    } else {
      const readRows = async (selection: string) => {
      let query = client.from("fan_live_games").select(selection);
      if (schedule) {
        query = query.eq("status", "scheduled").gte("scheduled_at", now.toISOString()).lte("scheduled_at", until);
        if (schedule.kind === "team") {
          validId(schedule.id);
          query = query.or("team_id.eq." + schedule.id + ",opponent_team_id.eq." + schedule.id);
        } else {
          if (!schedule.country || !schedule.name.trim()) return { data: [], error: null };
          query = query.eq("league_name", schedule.name).eq("country", schedule.country);
        }
      } else if(fixtureView==="past") query=query.in("status",["scheduled","live","final","finished","postponed","cancelled","abandoned"]).gte("scheduled_at",since).lt("scheduled_at",now.toISOString());
      else if(fixtureView) query=query.in("status",["scheduled","postponed","cancelled","abandoned"]).gte("scheduled_at",now.toISOString()).lte("scheduled_at",until);
      else query = query.in("status", ["scheduled", "live", "final", "finished", "cancelled", "postponed", "abandoned"]).gte("scheduled_at", since).lte("scheduled_at", until);
      return await awaitAbortable(()=>query.order("scheduled_at", { ascending: true, nullsFirst: false }).order("id").limit(500).abortSignal(timer.signal),timer.signal,"Games could not load.");
      };
      const fixtureFields="id,team_id,opponent_team_id,opponent_name,status,started_at,ends_at,scheduled_at,league_name,country";
      let result = await readRows(fixtureView?fixtureFields:fields + ",score_updated_at,provider_source");
      if (!fixtureView&&result.error?.code === "42703") result = await readRows(fields + ",score_updated_at");
      if (!fixtureView&&result.error?.code === "42703") result = await readRows(fields);
      if (result.error) throw new Error("Games could not load.");
      games = (result.data ?? []) as unknown as LiveGame[];
    }
    if (games.some(game => !uuid.test(game.id) || !uuid.test(game.team_id) || (game.opponent_team_id && !uuid.test(game.opponent_team_id)))) throw new Error("Invalid game response");
    // Also enforce the same bound on the player prediction API response. Avoid
    // fetching crests for irrelevant, unverified or several-week-old matches.
    const recent = Date.parse(since), future = Date.parse(until);
    const visible = games.filter(game => {
      const tip = Date.parse(game.scheduled_at || "");
      return Number.isFinite(tip) && tip >= recent && tip <= future
        && (fixtureView==="past" || !(game.status === "scheduled" && tip < now.getTime() - 4 * 3600000));
    });
    const matched = schedule ? upcomingEntityGames(visible, schedule, now.getTime()) : fixtureView==="past"?visible.filter(game=>Date.parse(game.scheduled_at||"")<now.getTime()):fixtureView?visible.filter(game=>fixtureScheduleState(game,now.getTime()).upcoming):visible;
    const ids = [...new Set(matched.flatMap(game => [game.team_id, game.opponent_team_id].filter((value): value is string => Boolean(value))))];
    const teams: Record<string, GameTeam> = {};
    // Bound every IN filter. A women's fixture can be stored with its side as the away team.
    for (let offset = 0; offset < ids.length; offset += 50) {
      const chunk = ids.slice(offset, offset + 50);
      const requests = [client.from("teams").select("id,name,logo_url,logo_bg").in("id", chunk).eq("basketball_type", side).abortSignal(timer.signal)];
      if (side === "womens") requests.push(client.from("womens_teams").select("id,name,logo_url,logo_bg").in("id", chunk).abortSignal(timer.signal));
      for (const result of await awaitAbortable(()=>Promise.all(requests),timer.signal,"Game teams could not load.")) {
        if (result.error) throw new Error("Game teams could not load.");
        for (const team of result.data ?? []) if (ids.includes(team.id)) teams[team.id] = team;
      }
    }
    if (timer.signal.aborted) throw Error("Games could not load.");
    return { teams, games: matched.filter(game => teams[game.team_id] || teams[game.opponent_team_id || ""]) };
  } finally { timer.clear(); }
}
/** Exact ID reads use the same RLS as discovery without its date, side or row cap. */
export async function readLinkedLiveGame(client: SupabaseClient, id: string, owner: string, token: string) {
  validId(id);
  validId(owner);
  if (!validGameBearer(token)) throw Error("Verify access again.");
  const timer = deadline();
  const bearer = "Bearer " + token;
  async function verifySession() {
    const { data, error } = await readWithDeadline(()=>client.auth.getSession(),5000);
    if (timer.signal.aborted || error || data.session?.user.id !== owner || !sameAuthSessionToken(token, data.session.access_token)) {
      throw Error("Game session changed.");
    }
  }
  try {
    await verifySession();
    const read = (selection: string) => client.from("fan_live_games").select(selection).eq("id", id)
      .setHeader("Authorization", bearer).abortSignal(timer.signal).maybeSingle();
    let result = await read(fields + ",score_updated_at,provider_source");
    if (result.error?.code === "42703") result = await read(fields + ",score_updated_at");
    if (result.error?.code === "42703") result = await read(fields);
    if (result.error || timer.signal.aborted) throw Error("Game room unavailable.");
    await verifySession();
    if (!result.data) return { games: [] as LiveGame[], teams: {} as Record<string, GameTeam> };
    const game = result.data as unknown as LiveGame;
    if (game.id !== id || !uuid.test(game.team_id) || (game.opponent_team_id && !uuid.test(game.opponent_team_id))) {
      throw Error("Invalid game response.");
    }
    const ids = [game.team_id, game.opponent_team_id].filter((value): value is string => Boolean(value));
    const [canonical, legacy] = await Promise.all([
      client.from("teams").select("id,name,logo_url,logo_bg").in("id", ids).setHeader("Authorization", bearer).abortSignal(timer.signal),
      client.from("womens_teams").select("id,name,logo_url,logo_bg").in("id", ids).setHeader("Authorization", bearer).abortSignal(timer.signal),
    ]);
    if (canonical.error || legacy.error) throw Error("Game teams unavailable.");
    await verifySession();
    const teams = Object.fromEntries([...legacy.data ?? [], ...canonical.data ?? []]
      .filter(team => ids.includes(team.id)).map(team => [team.id, team]));
    return { games: [game], teams };
  } finally {
    timer.clear();
  }
}

async function gameSessionBearer(client:SupabaseClient,owner:string,signal:AbortSignal,expected?:string) {
  const {data,error}=await readWithDeadline(()=>client.auth.getSession(),5000);
  const token=data.session?.access_token;
  if(signal.aborted||error||data.session?.user.id!==owner||typeof token!=="string"||!token||token.length>16384||/\s/.test(token))throw Error("Game session changed.");
  const header="Bearer "+token;
  if(expected!==undefined&&expected!==header)throw Error("Game session changed.");
  return header;
}

export async function readGameRoom(client: SupabaseClient, gameId: string, userId: string, options?: { includeClosedHistory?: boolean; includeAvatars?: boolean }) {
  const timer = deadline();
  try {
    validId(gameId); validId(userId);
    const bearer = await gameSessionBearer(client,userId,timer.signal);
    const [room, controls, globalBlocksResult] = await awaitAbortable(()=>Promise.all([
      client.rpc("fan_live_chat_room_open", { p_game_id: gameId }).setHeader("Authorization",bearer).abortSignal(timer.signal),
      client.from("fan_live_chat_user_controls").select("target_user_id,is_blocked,is_muted").eq("user_id", userId).setHeader("Authorization",bearer).abortSignal(timer.signal),
      client.from("user_blocks").select("blocked_id").eq("blocker_id",userId).limit(501).setHeader("Authorization",bearer).abortSignal(timer.signal),
    ]),timer.signal,"Chat access could not be verified.");
    if (room.error || controls.error || globalBlocksResult.error || !Array.isArray(globalBlocksResult.data) || globalBlocksResult.data.length>500 || globalBlocksResult.data.some(row=>!row||typeof row.blocked_id!=="string"||!uuid.test(row.blocked_id)) || typeof room.data !== "boolean") throw new Error("Chat access could not be verified.");
    await gameSessionBearer(client,userId,timer.signal,bearer);
    if (!room.data && !options?.includeClosedHistory) return { open: false, controls: [] as ChatControl[], messages: [] as ChatMessage[], names: {} as Record<string, string>, avatars: {} as Record<string, string> };
    if (!Array.isArray(controls.data) || controls.data.some(row=>!row||!uuid.test(row.target_user_id)||typeof row.is_blocked!=="boolean"||typeof row.is_muted!=="boolean")) throw Error("Chat safety controls could not be verified.");
    const result = await awaitAbortable(()=>client.from("fan_live_chat_messages").select("id,body,created_at,user_id").eq("game_id", gameId).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(200).setHeader("Authorization",bearer).abortSignal(timer.signal),timer.signal,"Chat history could not be verified.");
    if (result.error || !Array.isArray(result.data) || result.data.length>200 || result.data.some(row=>!row||!uuid.test(row.id)||!uuid.test(row.user_id)||typeof row.body!=="string"||row.body.length>500||typeof row.created_at!=="string"||!Number.isFinite(Date.parse(row.created_at)))) throw new Error("Chat history could not be verified.");
    const blocked = new Set((controls.data ?? []).filter(row => row.is_blocked || row.is_muted).map(row => row.target_user_id));
    const globalBlocks = new Set(globalBlocksResult.data.map(row=>row.blocked_id));
    const messages = ((result.data ?? []) as ChatMessage[]).filter(row => !blocked.has(row.user_id) && !globalBlocks.has(row.user_id)).reverse();
    const authorIds = [...new Set(messages.map(row => row.user_id))];
    const names: Record<string, string> = {}, avatars: Record<string, string> = {};
    // Names are optional; missing profile visibility never expands access to the message body.
    for (let offset = 0; offset < authorIds.length; offset += 50) {
      const profiles = await awaitAbortable(()=>client.from("profiles").select(options?.includeAvatars ? "id,display_name,avatar_url" : "id,display_name").in("id", authorIds.slice(offset, offset + 50)).setHeader("Authorization",bearer).abortSignal(timer.signal),timer.signal,"Chat could not load.");
      if (!profiles.error && Array.isArray(profiles.data)) for (const profile of profiles.data as unknown[]) if (profile&&typeof profile==="object"&&"id" in profile&&typeof profile.id==="string"&&authorIds.slice(offset,offset+50).includes(profile.id)) {
        if("display_name" in profile&&typeof profile.display_name === "string") names[profile.id] = profile.display_name;
        if(options?.includeAvatars && "avatar_url" in profile && typeof profile.avatar_url==="string") avatars[profile.id]=profile.avatar_url;
      }
    }
    await gameSessionBearer(client,userId,timer.signal,bearer);
    return { open: room.data, controls: (controls.data ?? []) as ChatControl[], messages, names, avatars };
  } finally { timer.clear(); }
}
export async function sendGameMessage(client: SupabaseClient, gameId: string, userId: string, text: string) {
  const timer = deadline();
  try {
    validId(gameId); validId(userId);
    const body = text.trim();
    if (!body || body.length > 500) throw new Error("Write a message of up to 500 characters.");
    const bearer = await gameSessionBearer(client,userId,timer.signal);
    const room = await client.rpc("fan_live_chat_room_open", { p_game_id: gameId }).setHeader("Authorization",bearer).abortSignal(timer.signal);
    if (room.error || room.data !== true) throw new Error("This chat room is closed.");
    await gameSessionBearer(client,userId,timer.signal,bearer);
    const result = await client.from("fan_live_chat_messages").insert({ game_id: gameId, user_id: userId, body }).select("id,body,created_at,user_id").setHeader("Authorization",bearer).abortSignal(timer.signal).single();
    if (result.error) throw new Error(result.error.message.includes("SLOW_MODE") ? "Wait two seconds between messages. Your draft is retained." : result.error.message.includes("CHAT_CLOSED") ? "This chat room is closed. Your draft is retained." : "Message could not be confirmed. Your draft is retained.");
    await gameSessionBearer(client,userId,timer.signal,bearer);
    if (!result.data || result.data.user_id!==userId || result.data.body!==body || !uuid.test(result.data.id)) throw Error("Message could not be confirmed. Your draft is retained.");
    return result.data as ChatMessage;
  } finally { timer.clear(); }
}
export async function setGameChatControl(client: SupabaseClient, userId: string, target: string, blocked: boolean, muted: boolean) {
  const timer = deadline();
  try {
    validId(userId); validId(target);
    if (userId === target) throw new Error("Choose another member.");
    const bearer = await gameSessionBearer(client,userId,timer.signal);
    const result = await client.from("fan_live_chat_user_controls").upsert({ user_id: userId, target_user_id: target, is_blocked: blocked, is_muted: muted, updated_at: new Date().toISOString() }, { onConflict: "user_id,target_user_id" }).setHeader("Authorization",bearer).abortSignal(timer.signal);
    if (result.error) throw new Error("Chat controls could not be saved.");
    await gameSessionBearer(client,userId,timer.signal,bearer);
  } finally { timer.clear(); }
}
export async function reportGameMessage(client: SupabaseClient, gameId: string, userId: string, message: ChatMessage, reason: string, details: string) {
  const timer = deadline();
  try {
    for (const value of [gameId, userId, message.id, message.user_id]) validId(value);
    if (userId === message.user_id || !["harassment", "spam", "hate", "threat", "other"].includes(reason) || details.length > 500) throw new Error("Invalid message report.");
    const bearer = await gameSessionBearer(client,userId,timer.signal);
    const result = await client.from("fan_live_chat_reports").insert({ game_id: gameId, reporter_id: userId, message_id: message.id, reported_user_id: message.user_id, reason, details: details.trim() || null }).setHeader("Authorization",bearer).abortSignal(timer.signal);
    if (result.error) throw new Error(result.error.code === "23505" ? "You have already reported this message." : "Report could not be confirmed. Try again.");
    await gameSessionBearer(client,userId,timer.signal,bearer);
  } finally { timer.clear(); }
}
export async function readPrediction(origin: string, token: string, gameId: string, request: NativeJsonFetch = fetch): Promise<Prediction> {
  const timer = deadline();
  try {
    validId(gameId); const url = api(origin); url.searchParams.set("gameId", gameId);
    if (!validGameBearer(token)) throw new Error("Sign in again to view predictions.");
    const response = await awaitAbortable(()=>request(url.toString(), { headers: { Authorization: `Bearer ${token}` }, cache: "no-store", redirect: "error", signal: timer.signal }), timer.signal, "Predictions could not load.");
    const data = await awaitAbortable(()=>response.json(), timer.signal, "Predictions could not load.");
    const count = (value: unknown) => Number.isSafeInteger(value) && Number(value) >= 0;
    if (timer.signal.aborted || !response.ok || !data || typeof data!=="object" || typeof data.locked !== "boolean" || !count(data.total_picks) || (data.my_pick !== null && (typeof data.my_pick!=="string" || !uuid.test(data.my_pick))) || (data.my_pick!==null && data.total_picks===0)) throw new Error("Predictions could not be verified.");
    const result = data.results;
    if (result !== null && (!result || !uuid.test(result.winner_team_id) || !count(result.total_picks) || !count(result.correct_picks) || result.correct_picks>result.total_picks || result.total_picks!==data.total_picks || typeof result.winner_percent !== "number" || !Number.isFinite(result.winner_percent) || result.winner_percent < 0 || result.winner_percent > 100)) throw new Error("Invalid prediction results");
    return { my_pick: data.my_pick, locked: data.locked, total_picks: data.total_picks, results: result ? { winner_team_id: result.winner_team_id, total_picks: result.total_picks, correct_picks: result.correct_picks, winner_percent: result.winner_percent } : null };
  } finally { timer.clear(); }
}
export async function pickGameWinner(origin: string, token: string, gameId: string, teamId: string, request: NativeJsonFetch = fetch) {
  const timer = deadline();
  try {
    validId(gameId); validId(teamId); const url = api(origin);
    if (!validGameBearer(token)) throw new Error("Sign in again before making a prediction.");
    const response = await awaitAbortable(()=>request(url.toString(), { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, cache: "no-store", redirect: "error", signal: timer.signal, body: JSON.stringify({ gameId, pickedTeamId: teamId }) }), timer.signal, "Pick could not be confirmed. Check your selection before retrying.");
    const data = await awaitAbortable(()=>response.json(), timer.signal, "Pick could not be confirmed. Check your selection before retrying.");
    if (timer.signal.aborted || !response.ok || !data || data.ok !== true || data.picked_team_id !== teamId) throw new Error(response.status === 409 ? "Picks are locked at tip-off." : "Pick could not be confirmed. Try again.");
  } finally { timer.clear(); }
}

/** Predictions are only actionable for two distinct mapped teams before tip-off. */
export function predictionMatchupReady(game: Pick<LiveGame,"team_id"|"opponent_team_id">) {
  return uuid.test(game.team_id) && typeof game.opponent_team_id === "string" && uuid.test(game.opponent_team_id) && game.team_id.toLowerCase() !== game.opponent_team_id.toLowerCase();
}
