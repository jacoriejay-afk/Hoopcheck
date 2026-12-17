import { arenaApiEndpoint } from "./arenaApiEndpoint.ts";
import type {NativeJsonFetch} from "./firstPartyJsonTypes.ts";
import {awaitAbortable} from "./awaitAbortable.ts";
export const nativeArenaClubEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_CLUB_STATUS_ENABLED==="true";
export const arenaClubEndpoint="https://hoopcheck.online/api/native2/arena-club-status";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type ClubSetup="venue_required"|"issuer_required"|"mapping_and_issuer_present";
export type ClubSetupGame={gameId:string;opponentName:string;scheduledAt:string;setup:ClubSetup};
export const clubSetupLabels:Record<ClubSetup,string>={venue_required:"Confirmed venue required",issuer_required:"Authorized attendance issuer required",mapping_and_issuer_present:"Venue mapping and enabled issuer present · operational acceptance required"};
export function parseClubSetup(value:unknown,teamId:string):{games:ClubSetupGame[];limited:boolean}{
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Unavailable");
 const row=value as Record<string,unknown>;
 if(row.teamId!==teamId||typeof row.limited!=="boolean"||!Array.isArray(row.games)||row.games.length>50)throw Error("Unavailable");
 const seen=new Set<string>();
 const games:ClubSetupGame[]=row.games.map(value=>{
  if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Unavailable");
  const g=value as Record<string,unknown>;
  if(typeof g.gameId!=="string"||!uuid.test(g.gameId)||seen.has(g.gameId)||typeof g.opponentName!=="string"||g.opponentName.length>200||typeof g.scheduledAt!=="string"||!Number.isFinite(Date.parse(g.scheduledAt))||typeof g.setup!=="string"||!Object.hasOwn(clubSetupLabels,g.setup))throw Error("Unavailable");
  seen.add(g.gameId);
  return {gameId:g.gameId,opponentName:g.opponentName,scheduledAt:g.scheduledAt,setup:g.setup as ClubSetup};
 });
 return {games,limited:row.limited};
}
export async function readArenaClubSetup(teamId:string,token:string,signal:AbortSignal,request:NativeJsonFetch=fetch){
 if(!uuid.test(teamId)||!token||token.length>8192||/\s/.test(token)||signal.aborted)throw Error("Unavailable");
 const id=teamId.toLowerCase();
 const endpoint=arenaApiEndpoint("arena-club-status");
 const result=await awaitAbortable(()=>request(endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify({teamId:id}),signal,cache:"no-store",redirect:"error"}),signal,"Unavailable");
 if(!result.ok||result.redirected||result.url!==endpoint||signal.aborted)throw Error("Unavailable");
 return parseClubSetup(await awaitAbortable(()=>result.json(),signal,"Unavailable"),id);
}
