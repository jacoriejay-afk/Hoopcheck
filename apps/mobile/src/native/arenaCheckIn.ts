import { arenaApiEndpoint } from "./arenaApiEndpoint.ts";
import {awaitAbortable} from "./awaitAbortable.ts";
export const arenaCheckInEndpoint="https://hoopcheck.online/api/native2/arena-checkin";
export const nativeArenaSubmissionEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_SUBMISSION_ENABLED==="true";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type ArenaVenue={gameId:string;venueId:string;venueName:string};
export function parseArenaVenue(value:unknown,gameId:string):ArenaVenue{
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Venue unavailable");
 const row=value as Record<string,unknown>;
 if(row.gameId!==gameId||typeof row.venueId!=="string"||!uuid.test(row.venueId)||typeof row.venueName!=="string"||!row.venueName.trim()||row.venueName.length>160)throw Error("Venue unavailable");
 return {gameId,venueId:row.venueId,venueName:row.venueName};
}
export function parseArenaCheckIn(value:unknown,venue:ArenaVenue){
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Check-in unavailable");
 const row=value as Record<string,unknown>;
 if(row.gameId!==venue.gameId||row.venueId!==venue.venueId||(row.status!=="pending"&&row.status!=="verified"&&row.status!=="rejected"))throw Error("Check-in unavailable");
 return row.status;
}
async function send(body:Record<string,unknown>,token:string,signal:AbortSignal,request:typeof fetch){
 if(!token||token.length>8192||/\s/.test(token)||signal.aborted)throw Error("Check-in unavailable");
 const endpoint=arenaApiEndpoint("arena-checkin");
 const result=await awaitAbortable(()=>request(endpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body),signal,redirect:"error",cache:"no-store"}),signal,"Check-in unavailable");
 if(!result.ok||result.redirected||result.url!==endpoint||signal.aborted)throw Error("Check-in unavailable");
 const value:unknown=await awaitAbortable(()=>result.json(),signal,"Check-in unavailable");
 if(signal.aborted)throw Error("Check-in unavailable");
 return value;
}
export async function readArenaVenue(gameId:string,token:string,signal:AbortSignal,request:typeof fetch=fetch){
 if(!uuid.test(gameId))throw Error("Venue unavailable");
 return parseArenaVenue(await send({action:"venue",gameId},token,signal,request),gameId);
}
export async function submitArenaCheckIn(venue:ArenaVenue,consent:boolean,token:string,signal:AbortSignal,request:typeof fetch=fetch){
 if(consent!==true||!uuid.test(venue.gameId)||!uuid.test(venue.venueId))throw Error("Check-in unavailable");
 return parseArenaCheckIn(await send({action:"checkin",gameId:venue.gameId,venueId:venue.venueId,consent:true},token,signal,request),venue);
}
