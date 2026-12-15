import type { SupabaseClient } from "@supabase/supabase-js";
import { sameAuthSessionToken } from "./auth/mfa-core.ts";
import { probeWebApi, type HealthSnapshot } from "./adminSystemHealth.ts";
export async function readAdminSystemHealth(client:SupabaseClient,uid:string,origin:""|"https://hoopcheck.online",signal:AbortSignal):Promise<HealthSnapshot>{
 const session=await client.auth.getSession(),token=session.data.session?.access_token;
 if(signal.aborted||session.error||session.data.session?.user.id!==uid||!token)throw Error("Staff session unavailable");
 const header="Bearer "+token;
 const verify=async()=>{
  const current=await client.auth.getSession();
  if(signal.aborted||current.error||current.data.session?.user.id!==uid||!sameAuthSessionToken(token,current.data.session?.access_token??""))throw Error("Staff session changed");
  const identity=await client.auth.getUser(token);
  if(signal.aborted||identity.error||identity.data.user?.id!==uid||!identity.data.user.email_confirmed_at)throw Error("Staff session unavailable");
  const [role,active]=await Promise.all([
   client.rpc("is_current_user_admin_or_moderator").setHeader("Authorization",header).abortSignal(signal),
   client.rpc("confirm_active_account_session").setHeader("Authorization",header).abortSignal(signal)
  ]);
  const after=await client.auth.getSession();
  if(signal.aborted||role.error||role.data!==true||active.error||active.data!==true||after.error||after.data.session?.user.id!==uid||!sameAuthSessionToken(token,after.data.session?.access_token??""))throw Error("Staff access unavailable");
 };
 await verify();
 const [web,queue]=await Promise.all([probeWebApi(origin,signal),client.from("support_tickets").select("id",{head:true,count:"exact"}).eq("category","billing").in("priority",["high","urgent"]).in("status",["open","in_progress","waiting_on_user"]).setHeader("Authorization",header).abortSignal(signal)]);
 await verify();
 const count=queue.error||queue.count===null||!Number.isSafeInteger(queue.count)||queue.count<0?null:queue.count;
 return {web,database:count===null?"unknown":"reachable",billingTickets:count,checkedAt:new Date().toISOString()};
}
