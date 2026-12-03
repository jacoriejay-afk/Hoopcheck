import type {SupabaseClient} from "@supabase/supabase-js";
import {NATIVE2_ENABLED} from "../lib/native2/contracts";
import {readWithDeadline} from "./readDeadline";
const uuid=/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export type AttendanceStatus="none"|"pending"|"verified"|"rejected";
export function parseArenaAttendance(row:unknown,owner:string,gameId:string,now=Date.now()):AttendanceStatus{
 if(!uuid.test(owner)||!uuid.test(gameId)||!Number.isFinite(now))throw Error("Invalid attendance request.");
 if(row===null)return "none";
 if(!row||typeof row!=="object"||Array.isArray(row))throw Error("Attendance status unavailable.");
 const value=row as Record<string,unknown>;
 if(value.user_id!==owner||value.game_id!==gameId||typeof value.id!=="string"||!uuid.test(value.id)||typeof value.checked_in_at!=="string")throw Error("Attendance status unavailable.");
 const date=Date.parse(value.checked_in_at);
 if(!Number.isFinite(date)||date>now+60000)throw Error("Attendance status unavailable.");
 if(value.status!=="pending"&&value.status!=="verified"&&value.status!=="rejected")throw Error("Attendance status unavailable.");
 return value.status;
}
export async function readArenaAttendance(client:SupabaseClient,owner:string,gameId:string,signal:AbortSignal,current:()=>boolean):Promise<AttendanceStatus>{
 if(!NATIVE2_ENABLED.arenaCheckIn)throw Error("Arena Check-In is not available yet.");
 if(!uuid.test(owner)||!uuid.test(gameId)||signal.aborted||!current())throw Error("Invalid attendance request.");
 const before=await readWithDeadline(()=>client.auth.getSession());
 const token=before.data.session?.access_token;
 if(before.error||before.data.session?.user.id!==owner||!token||/\s/.test(token)||signal.aborted||!current())throw Error("Session changed.");
 const result=await readWithDeadline(()=>client.from("native2_arena_checkins").select("id,user_id,game_id,status,checked_in_at").eq("user_id",owner).eq("game_id",gameId).setHeader("Authorization","Bearer "+token).abortSignal(signal).maybeSingle(),15000);
 const after=await readWithDeadline(()=>client.auth.getSession());
 if(result.error||after.error||after.data.session?.user.id!==owner||after.data.session.access_token!==token||signal.aborted||!current())throw Error("Attendance status unavailable.");
 return parseArenaAttendance(result.data,owner,gameId);
}
