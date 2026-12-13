import type { SupabaseClient } from "@supabase/supabase-js";
import { probeWebApi, type HealthSnapshot } from "./adminSystemHealth";
async function verifiedStaff(client:SupabaseClient,uid:string,signal:AbortSignal) {
  const session=await client.auth.getSession();
  const token=session.data.session?.access_token;
  if(signal.aborted||session.error||session.data.session?.user.id!==uid||!token)throw Error("Staff session unavailable");
  const identity=await client.auth.getUser(token);
  const role=await client.rpc("is_current_user_admin_or_moderator").setHeader("Authorization","Bearer "+token).abortSignal(signal);
  const after=await client.auth.getSession();
  if(signal.aborted||identity.error||identity.data.user?.id!==uid||role.error||role.data!==true||after.error||after.data.session?.user.id!==uid)throw Error("Staff access unavailable");
  return "Bearer "+token;
}
export async function readAdminSystemHealth(client:SupabaseClient,uid:string,origin:""|"https://hoopcheck.online",signal:AbortSignal):Promise<HealthSnapshot> {
  const header=await verifiedStaff(client,uid,signal);
  const [web,queue]=await Promise.all([probeWebApi(origin,signal),client.from("support_tickets").select("id",{head:true,count:"exact"}).eq("category","billing").in("priority",["high","urgent"]).in("status",["open","in_progress","waiting_on_user"]).setHeader("Authorization",header).abortSignal(signal)]);
  await verifiedStaff(client,uid,signal);
  const count=queue.error||!Number.isSafeInteger(queue.count)||queue.count===null||queue.count<0?null:queue.count;
  return {web,database:count===null?"unknown":"reachable",billingTickets:count,checkedAt:new Date().toISOString()};
}
