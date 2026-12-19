import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { uuidPattern } from "./identifiers";
import { assuranceForVerifiedUser } from "../auth/mfa-core";
import { createAuthClient } from "../server/supabase-auth";
import { workspaceAccountIsActive } from "./session-access";

export const referralCookie = "hoopcheck-ambassador-referral";


export function ambassadorDb() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function getAmbassadorWorkspace(userId: string, signal?: AbortSignal) {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) return false;
  const query = ambassadorDb().from("ambassador_grants").select("id").eq("user_id", userId);
  const { data, error } = await (signal ? query.abortSignal(signal) : query).maybeSingle();
  return !error && Boolean(data);
}

export async function getActiveReferral() {
  const token = (await cookies()).get(referralCookie)?.value;
  return token && uuidPattern.test(token) ? token : null;
}

export async function requireAmbassadorSession(route: string, ownerOnly = false) {
  const auth = await createAuthClient();
  const { data: session } = await auth.auth.getSession();
  if (!session.session?.access_token) redirect(`/login?returnTo=${encodeURIComponent(route)}`);
  const token = session.session.access_token;
  const { data: { user } } = await auth.auth.getUser(token);
  if (!user) redirect(`/login?returnTo=${encodeURIComponent(route)}`);
  const { data } = await auth.auth.getClaims(token);
  if (data?.claims.role !== "authenticated" || data.claims.sub !== user.id || !user.email_confirmed_at) notFound();

  const security = assuranceForVerifiedUser(token, user);
  if (security.required) redirect(`/auth/verify?returnTo=${encodeURIComponent(route)}`);
  if (!await workspaceAccountIsActive(auth, user.id)) notFound();

  if (ownerOnly) {
    const { data: owner, error } = await auth.rpc("is_approved_claim_owner");
    if (error || owner !== true) notFound();
  }
  return user;
}
