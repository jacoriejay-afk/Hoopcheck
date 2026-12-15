import type {supabase} from "../lib/supabase";
import {awaitAbortable} from "./awaitAbortable.ts";

type Action = "read"|"set"|"remove";
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

/** Uses the existing viewer-owned reminder table. No provider delivery is implied. */
export async function gameReminder(
 client:typeof supabase,owner:string,gameId:string,action:Action,signal:AbortSignal,mayWrite:()=>boolean,
):Promise<boolean>{
 if(!uuid.test(gameId)||signal.aborted||!owner)throw Error("Reminder unavailable");
 const getSession=()=>awaitAbortable(()=>client.auth.getSession(),signal,"Reminder unavailable");
 const before=await getSession(),session=before.data.session;
 if(before.error||session?.user.id!==owner||!session.access_token||signal.aborted)throw Error("Reminder unavailable");
 if(action!=="read"&&!mayWrite())throw Error("Reminder unavailable");
 const table=client.from("fan_live_game_reminders");
 const query=action==="set"?table.insert({user_id:owner,game_id:gameId}).select("game_id")
  :action==="remove"?table.delete().eq("user_id",owner).eq("game_id",gameId).select("game_id")
  :table.select("game_id").eq("user_id",owner).eq("game_id",gameId);
 let result=await awaitAbortable(()=>query.setHeader("Authorization","Bearer "+session.access_token).abortSignal(signal).maybeSingle(),signal,"Reminder unconfirmed");
 // Another client may have saved the same reminder since the last read.
 // Only recover a uniqueness conflict when the exact owned row is visible.
 if(action==="set"&&result.error?.code==="23505"){
  result=await awaitAbortable(()=>client.from("fan_live_game_reminders").select("game_id")
   .eq("user_id",owner).eq("game_id",gameId)
   .setHeader("Authorization","Bearer "+session.access_token).abortSignal(signal).maybeSingle(),signal,"Reminder unconfirmed");
 }
 const after=await getSession();
 if(after.error||after.data.session?.user.id!==owner||after.data.session.access_token!==session.access_token||signal.aborted)throw Error("Reminder unavailable");
 if(result.error||((action!=="read"||result.data!==null)&&result.data?.game_id!==gameId))throw Error("Reminder unconfirmed");
 return action!=="remove"&&result.data!==null;
}
