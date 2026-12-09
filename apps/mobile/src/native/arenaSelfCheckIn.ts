import {awaitAbortable} from "./awaitAbortable.ts";
import {arenaPublicLogo} from "./arenaLogo.ts";
export const nativeArenaSelfEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_SELF_CHECKIN_ENABLED==="true";
export const arenaSelfEndpoint="https://hoopcheck.online/api/native2/arena-self-checkin";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type SelfAttendance={gameId:string;recordedAt:string;status:"self_reported";gameLabel?:string;homeName?:string;awayName?:string;homeLogoUrl?:string|null;awayLogoUrl?:string|null};
function object(value:unknown):Record<string,unknown>{
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Self check-in unavailable");
 return value as Record<string,unknown>;
}
export function parseSelfReceipt(value:unknown,gameId:string):"self_reported"{
 const row=object(value);
 if(row.mode!=="self_reported"||row.status!=="self_reported"||row.gameId!==gameId.toLowerCase())throw Error("Self check-in unavailable");
 return "self_reported";
}
export function parseSelfHistory(value:unknown):SelfAttendance[]{
 const row=object(value);
 if(row.mode!=="self_reported"||!Array.isArray(row.attendance)||row.attendance.length>50)throw Error("Attendance history unavailable");
 const seen=new Set<string>();
 return row.attendance.map(item=>{
  const r=object(item);
  if(typeof r.gameId!=="string"||!uuid.test(r.gameId)||typeof r.recordedAt!=="string"||!Number.isFinite(Date.parse(r.recordedAt))||r.status!=="self_reported"||seen.has(r.gameId.toLowerCase()))throw Error("Attendance history unavailable");
  seen.add(r.gameId.toLowerCase());
  const g=r.game&&typeof r.game==="object"&&!Array.isArray(r.game)?r.game as Record<string,unknown>:null;
  const label=g&&g.gameId===r.gameId&&typeof g.homeName==="string"&&g.homeName.length<=200&&typeof g.awayName==="string"&&g.awayName.length<=200?g.homeName+" vs "+g.awayName:undefined;
  const homeLogo=label?arenaPublicLogo(g?.homeLogoUrl,process.env.EXPO_PUBLIC_SUPABASE_URL):null,awayLogo=label?arenaPublicLogo(g?.awayLogoUrl,process.env.EXPO_PUBLIC_SUPABASE_URL):null;
  return {gameId:r.gameId.toLowerCase(),recordedAt:r.recordedAt,status:"self_reported",...(label?{gameLabel:label}:{}) ,...(homeLogo||awayLogo?{homeName:g!.homeName as string,awayName:g!.awayName as string,homeLogoUrl:homeLogo,awayLogoUrl:awayLogo}:{})};
 });
}
async function send(body:Record<string,unknown>,token:string,signal:AbortSignal,request:typeof fetch){
 if(!token||token.length>8192||/\s/.test(token)||signal.aborted)throw Error("Self check-in unavailable");
 const result=await awaitAbortable(()=>request(arenaSelfEndpoint,{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify(body),signal,redirect:"error",cache:"no-store"}),signal,"Self check-in unavailable");
 if(!result.ok||result.redirected||result.url!==arenaSelfEndpoint||signal.aborted)throw Error("Self check-in unavailable");
 return await awaitAbortable(()=>result.json(),signal,"Self check-in unavailable");
}
export async function submitArenaSelf(gameId:string,consent:boolean,token:string,signal:AbortSignal,request:typeof fetch=fetch){
 if(!uuid.test(gameId)||consent!==true)throw Error("Self check-in unavailable");
 return parseSelfReceipt(await send({action:"checkin",gameId:gameId.toLowerCase(),consent:true},token,signal,request),gameId);
}
export async function readArenaSelfHistory(token:string,signal:AbortSignal,request:typeof fetch=fetch){
 return parseSelfHistory(await send({action:"history"},token,signal,request));
}
