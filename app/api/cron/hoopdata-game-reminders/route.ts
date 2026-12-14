import {createHash,timingSafeEqual} from "node:crypto";
import {NextRequest,NextResponse} from "next/server";
import {createClient} from "@supabase/supabase-js";
import {GAME_CHAT_OPEN_EARLY_MINUTES} from "../../../../lib/game-availability";
export const dynamic="force-dynamic";
export const maxDuration=60;
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"no-store"}});
function reminderNotificationId(userId:string,gameId:string){
  const h=createHash("sha256").update(JSON.stringify(["hoopcheck:game-reminder:v1",userId,gameId])).digest("hex");
  return h.slice(0,8)+"-"+h.slice(8,12)+"-8"+h.slice(13,16)+"-a"+h.slice(17,20)+"-"+h.slice(20,32);
}

export async function POST(request:NextRequest){
 if(process.env.HOOPDATA_INDEPENDENT_REMINDERS_ENABLED!=="true")return reply({error:"Disabled"},404);
 const secret=process.env.LIVE_SCORES_CRON_SECRET;
 const a=Buffer.from(request.headers.get("authorization")??""),b=Buffer.from("Bearer "+(secret??""));
 if(!secret||a.length!==b.length||!timingSafeEqual(a,b))return reply({error:"Unauthorized"},401);
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!key)return reply({error:"Configuration required"},503);
 try{
 const db=createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}});
    // Send one in-app reminder when the pregame chat window opens.
    const { data: pendingReminders, error: reminderReadError } = await db.from("fan_live_game_reminders")
      .select("id,game_id,user_id").is("notified_at", null).limit(1000);
    if (reminderReadError) throw reminderReadError;
    const reminderGameIds = Array.from(new Set((pendingReminders || []).map(reminder => reminder.game_id)));
    if (reminderGameIds.length) {
      const { data: reminderGames, error: reminderGamesError } = await db.from("fan_live_games")
        .select("id,team_id,opponent_name,status,scheduled_at,started_at,ends_at")
        .in("id", reminderGameIds);
      if (reminderGamesError) throw reminderGamesError;
      const byId = new Map((reminderGames || []).map(game => [game.id, game]));
      const now = Date.now();
      for (const reminder of pendingReminders || []) {
        const game = byId.get(reminder.game_id);
        if (!game || !game.scheduled_at || ["cancelled","canceled","postponed","abandoned","final"].includes(String(game.status).toLowerCase())) continue;
        const tipoff = Date.parse(game.scheduled_at);
        const opens = tipoff - GAME_CHAT_OPEN_EARLY_MINUTES * 60 * 1000;
        const closes = game.ends_at ? Date.parse(game.ends_at) + 60 * 60 * 1000 : tipoff + 4 * 60 * 60 * 1000;
        if (!Number.isFinite(tipoff) || now < opens || now >= closes) continue;
        const { data: preferences, error: preferenceError } = await db.from("user_preferences").select("notifications_enabled")
          .eq("user_id", reminder.user_id).maybeSingle();
        // A failed preference lookup is not consent. Leave the reminder pending
        // so the next authorized sync can retry without notifying this account.
        if (preferenceError || (preferences && typeof preferences.notifications_enabled !== "boolean")) {
          continue;
        }
        if (preferences?.notifications_enabled !== false) {
          const id=reminderNotificationId(reminder.user_id,game.id);
          const { error: notificationError } = await db.from("notifications").upsert({
            id, user_id: reminder.user_id, target_type: "game", target_id: game.id,
            notification_type: "game_reminder", title: "Game chat is open",
            body: "Chat is open for " + (game.opponent_name || "your scheduled game") + ". Join the game room now.",
          },{onConflict:"id",ignoreDuplicates:true});
          if (notificationError) throw notificationError;
          const {data: saved,error: receiptError}=await db.from("notifications").select("id")
            .eq("id",id).eq("user_id",reminder.user_id).eq("target_type","game").eq("target_id",game.id)
            .eq("notification_type","game_reminder").maybeSingle();
          if(receiptError||saved?.id!==id)throw Error("Game reminder receipt unavailable");
        }
        const { error: markReminderError } = await db.from("fan_live_game_reminders")
          .update({ notified_at: new Date().toISOString() }).eq("id", reminder.id).is("notified_at", null);
        if (markReminderError) throw markReminderError;
      }
    }
 return reply({ok:true,providerRequests:0});
 }catch{return reply({error:"Reminder delivery unavailable"},503);}
}
