import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { GAME_CHAT_OPEN_EARLY_MINUTES } from "../game-availability.ts";

const PAGE_SIZE=200;
const CHUNK=50;
function chunks<T>(rows:readonly T[]) {
  const groups:T[][]=[];
  for(let i=0;i<rows.length;i+=CHUNK)groups.push(rows.slice(i,i+CHUNK));
  return groups;
}

function reminderNotificationId(userId:string,gameId:string){
  const h=createHash("sha256").update(JSON.stringify(["hoopcheck:game-reminder:v1",userId,gameId])).digest("hex");
  return h.slice(0,8)+"-"+h.slice(8,12)+"-8"+h.slice(13,16)+"-a"+h.slice(17,20)+"-"+h.slice(20,32);
}

type Fixture={id:string;opponent_name:string|null;status:string;scheduled_at:string;started_at:string|null;ends_at:string|null};
type Pending={id:string;game_id:string;user_id:string;fixture:Fixture|Fixture[]|null};
const eligible = (game:Fixture|null|undefined,now:number) => {
  const tip=game?.scheduled_at?Date.parse(game.scheduled_at):NaN;
  return game?.status==="scheduled"&&game.started_at===null&&game.ends_at===null&&tip>now&&
    tip<=now+GAME_CHAT_OPEN_EARLY_MINUTES*60_000;
};

/** Shared legacy/cutover worker. The server filters eligible fixtures before the
 * queue limit, so indefinitely pending past rows cannot starve today's games. */
export async function sendPregameReminders(db:SupabaseClient,clock:()=>number=Date.now){
  const now=clock();
  const signal=AbortSignal.timeout(8_000);
  const queued=await db.from("fan_live_game_reminders")
    .select("id,game_id,user_id,fixture:fan_live_games!inner(id,opponent_name,status,scheduled_at,started_at,ends_at)")
    .is("notified_at",null).eq("fixture.status","scheduled")
    .is("fixture.started_at",null).is("fixture.ends_at",null)
    .gt("fixture.scheduled_at",new Date(now).toISOString())
    .lte("fixture.scheduled_at",new Date(now+GAME_CHAT_OPEN_EARLY_MINUTES*60_000).toISOString())
    .order("id").limit(PAGE_SIZE).abortSignal(signal);
  if(queued.error||!queued.data)throw Error("Reminder queue unavailable");
  const rows=(queued.data as unknown as Pending[]).flatMap(row=>{
    const game=Array.isArray(row.fixture)?(row.fixture.length===1?row.fixture[0]:null):row.fixture;
    return game&&game.id===row.game_id&&eligible(game,now)?[{...row,game}]:[];
  });
  let marked=0,failed=false;
  for(const batch of chunks(rows)){
    const [prefs,current]=await Promise.all([
      db.from("user_preferences").select("user_id,notifications_enabled")
        .in("user_id",[...new Set(batch.map(row=>row.user_id))]).abortSignal(signal),
      db.from("fan_live_games").select("id,opponent_name,status,scheduled_at,started_at,ends_at")
        .in("id",[...new Set(batch.map(row=>row.game_id))]).abortSignal(signal),
    ]);
    if(prefs.error||!prefs.data||current.error||!current.data){failed=true;continue;}
    const preferences=new Map<string,boolean|null>();
    for(const row of prefs.data){
      // Duplicate or malformed results cannot opt an account in.
      preferences.set(row.user_id,preferences.has(row.user_id)||typeof row.notifications_enabled!=="boolean"?null:row.notifications_enabled);
    }
    const fixtures=new Map<string,Fixture>(current.data.map(row=>[row.id,row as Fixture]));
    const markIds:string[]=[];
    const deliveries=batch.flatMap(row=>{
      const game=fixtures.get(row.game_id);
      const pref=preferences.get(row.user_id);
      if(!game||game.scheduled_at!==row.game.scheduled_at||!eligible(game,clock())||pref===null)return [];
      // A reminder is already explicit per-game opt-in. Preserve the prior
      // global preference default; a confirmed false always suppresses it.
      if(pref===false){markIds.push(row.id);return [];}
      return [{reminderId:row.id,notification:{
        id:reminderNotificationId(row.user_id,game.id),user_id:row.user_id,target_type:"game",
        target_id:game.id,notification_type:"game_reminder",title:"Game chat is open",
        body:"Chat is open for "+(game.opponent_name||"your scheduled game")+". Join the game room now.",
      }}];
    });
    if(deliveries.length){
      const write=await db.from("notifications").upsert(deliveries.map(x=>x.notification),
        {onConflict:"id",ignoreDuplicates:true}).abortSignal(signal);
      if(write.error)failed=true;
      else{
        const receipt=await db.from("notifications").select("id,user_id,target_id,target_type,notification_type")
          .in("id",deliveries.map(x=>x.notification.id)).abortSignal(signal);
        if(receipt.error||!receipt.data)failed=true;
        else{
          const saved=new Map(receipt.data.map(row=>[row.id,row]));
          for(const {reminderId,notification} of deliveries){
            const row=saved.get(notification.id);
            if(row?.user_id===notification.user_id&&row.target_id===notification.target_id&&
              row.target_type==="game"&&row.notification_type==="game_reminder")markIds.push(reminderId);
            else failed=true;
          }
        }
      }
    }
    if(markIds.length){
      const receipt=await db.from("fan_live_game_reminders").update({notified_at:new Date(clock()).toISOString()})
        .in("id",markIds).is("notified_at",null).select("id").abortSignal(signal);
      if(receipt.error||!receipt.data)failed=true;
      else marked+=receipt.data.length;
    }
  }
  if(failed)throw Error("Some game reminders remain pending");
  return {eligible:rows.length,marked};
}
