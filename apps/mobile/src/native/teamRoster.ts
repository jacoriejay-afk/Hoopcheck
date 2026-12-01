import type { SupabaseClient } from "@supabase/supabase-js";
import { canBrowsePlayers, type PlayerViewer } from "./playerProfiles.ts";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type RosterSpot = { id: string; title: string; description: string | null; season: string | null; expires_at: string | null };
function bounded<T>(request:()=>PromiseLike<T>,signal:AbortSignal):Promise<T>{
  return new Promise((resolve,reject)=>{
    if(signal.aborted){reject(Error("Roster research cancelled. Try again."));return;}
    const cancel=()=>reject(Error("Roster research cancelled. Try again."));
    signal.addEventListener("abort",cancel,{once:true});
    Promise.resolve().then(request).then(resolve,reject).finally(()=>signal.removeEventListener("abort",cancel));
  });
}
/** Historical opt-in links, not a claim about a player's current club or free-agent status. */
export async function readTeamRoster(client: SupabaseClient, teamId: string, viewer: PlayerViewer, now = new Date(), outerSignal?:AbortSignal) {
  if (!uuid.test(teamId) || !uuid.test(viewer.id) || !canBrowsePlayers(viewer.accountType) || !Number.isFinite(now.getTime())) throw Error("Roster research is unavailable for this account.");
  const controller = new AbortController(); const signal=controller.signal;
  const cancel=()=>controller.abort(); if(outerSignal?.aborted)cancel();else outerSignal?.addEventListener("abort",cancel,{once:true});
  const timer = setTimeout(cancel, 15000);
  try {
    const initial=await bounded(()=>client.auth.getSession(),signal);
    const token=initial.data.session?.access_token;
    if(initial.error||initial.data.session?.user.id!==viewer.id||!token||/\s/.test(token))throw Error("Verify your account again.");
    const bearer="Bearer "+token;
    const checkSession=async()=>{
      const result=await bounded(()=>client.auth.getSession(),signal);
      if(signal.aborted||result.error||result.data.session?.user.id!==viewer.id||result.data.session.access_token!==token)throw Error("Your session changed. Verify your account again.");
    };
    const [history, opportunities] = await bounded(()=>Promise.all([
      client.from("player_career_stops").select("player_id,team_name,seasons").eq("team_id", teamId).eq("is_public", true).order("created_at", { ascending: false }).limit(24).setHeader("Authorization",bearer).abortSignal(signal),
      client.from("team_roster_spots").select("id,title,description,season,expires_at").eq("team_id", teamId).eq("status", "open").or(`expires_at.is.null,expires_at.gt.${now.toISOString()}`).order("created_at", { ascending: false }).limit(20).setHeader("Authorization",bearer).abortSignal(signal),
    ]),signal);
    if (history.error || opportunities.error || !Array.isArray(history.data) || history.data.length>24 || !Array.isArray(opportunities.data) || opportunities.data.length>20) throw Error("Roster research could not load. Try again.");
    await checkSession();
    const rows = history.data.filter(row => row && typeof row.player_id === "string" && uuid.test(row.player_id));
    const ids = [...new Set(rows.map(row => row.player_id as string))].slice(0, 12);
    const players: { id: string; name: string; position: string | null; verified: boolean; seasons: string[] }[] = [];
    let partial = rows.length!==history.data.length;
    for (let start = 0; start < ids.length; start += 4) {
      // Use the same authorized canonical RPC, but project only roster fields.
      // Do not fetch private owner fallback, avatar, biography or location.
      const batch = await bounded(()=>Promise.allSettled(ids.slice(start, start+4).map(async id=>{
        const result=await client.rpc("get_public_player_profile",{p_user_id:id}).setHeader("Authorization",bearer).abortSignal(signal);
        if(result.error||!Array.isArray(result.data)||result.data.length>1)throw Error("Player profile unavailable.");
        if(!result.data.length)return null;
        const row=result.data[0];
        if(!row||row.id!==id)throw Error("Unexpected player profile.");
        return {id,name:typeof row.display_name==="string"&&row.display_name.trim()?row.display_name.slice(0,100):"HoopCheck player",position:typeof row.player_position==="string"?row.player_position.slice(0,30):null,verified:row.player_verified===true};
      })),signal);
      await checkSession();
      for (const result of batch) {
        if (result.status === "rejected") { partial = true; continue; }
        const profile = result.value;
        if (profile) players.push({ ...profile, seasons: [...new Set(rows.filter(row => row.player_id === profile.id).map(row => typeof row.seasons === "string" ? row.seasons.slice(0, 80) : "").filter(Boolean))] });
      }
    }
    const spots: RosterSpot[] = opportunities.data.filter(row => row && typeof row.id==="string" && uuid.test(row.id) && typeof row.title === "string" && (row.expires_at===null || typeof row.expires_at==="string" && Number.isFinite(Date.parse(row.expires_at)) && Date.parse(row.expires_at)>now.getTime())).map(row => ({ id: row.id, title: row.title.slice(0, 160), description: typeof row.description === "string" ? row.description.slice(0, 2000) : null, season: typeof row.season === "string" ? row.season.slice(0, 80) : null, expires_at: row.expires_at }));
    await checkSession();
    return { players, spots, partial, limited: history.data.length === 24 || ids.length === 12 || opportunities.data.length === 20 };
  } finally { clearTimeout(timer); outerSignal?.removeEventListener("abort",cancel); controller.abort(); }
}
