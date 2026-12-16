import type { SupabaseClient } from "@supabase/supabase-js";
import { marketRole } from "../../../../lib/player-market/player-market-release.ts";
import { getActiveMembershipTier } from "../../../../lib/membership-tier.ts";
import { awaitAbortable } from "./awaitAbortable.ts";

export type MarketAccess =
 | { kind: "loading" | "signed-out" | "ineligible" | "premium-required" | "error" }
 | { kind: "eligible"; account: { id: string; role: "player" | "recruiter" } };

export async function readMarketAccess(client: SupabaseClient, signal: AbortSignal, timeoutMs = 8000): Promise<MarketAccess> {
 const controller = new AbortController();
 const cancel = () => controller.abort();
 if (signal.aborted) return { kind: "error" };
 signal.addEventListener("abort", cancel, { once: true });
 const timer = setTimeout(cancel, timeoutMs);
 const read = <T>(request: () => PromiseLike<T>) => awaitAbortable(request,controller.signal,"Could not verify market access");
 try {
  const {data,error} = await read(()=>client.auth.getSession());
  if (error) return {kind:"error"};
  const session = data.session;
  if (!session || session.user.is_anonymous) return {kind:"signed-out"};
  const id = session.user.id, token = session.access_token;
  if(!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)||!/^\S{1,16384}$/.test(token))return {kind:"error"};
  const verified = await read(()=>client.auth.getUser(token));
  if(verified.error||verified.data.user?.id!==id||verified.data.user.is_anonymous)return {kind:"error"};
  const profile = await read(()=>client.from("profiles").select("id,account_type").eq("id",id)
   .setHeader("Authorization","Bearer "+token).abortSignal(controller.signal).maybeSingle());
  if(profile.error||profile.data?.id!==id||typeof profile.data.account_type!=="string")return {kind:"error"};
  const role = marketRole(profile.data.account_type);
  const membership = role ? await read(()=>client.from("membership_entitlements").select("plan,status,current_period_end")
   .eq("user_id",id).setHeader("Authorization","Bearer "+token).abortSignal(controller.signal).maybeSingle()) : null;
  const after = await read(()=>client.auth.getSession());
  if(after.error||after.data.session?.user.id!==id||after.data.session.access_token!==token||controller.signal.aborted)return {kind:"error"};
  if(!role)return {kind:"ineligible"};
  if(!membership||membership.error)return {kind:"error"};
  return getActiveMembershipTier(membership.data)==="premium" ? {kind:"eligible",account:{id,role}} : {kind:"premium-required"};
 } catch { return {kind:"error"}; }
 finally { clearTimeout(timer);signal.removeEventListener("abort",cancel); }
}
