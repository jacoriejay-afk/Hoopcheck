import type { SupabaseClient } from "@supabase/supabase-js";

const uuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
export async function pinFeedSession(client: SupabaseClient, owner: string, signal: AbortSignal) {
  const session = async () => {
    const { data, error } = await client.auth.getSession();
    if (signal.aborted || error || data.session?.user.id !== owner || !data.session.access_token) throw Error("Verify your account again.");
    return data.session.access_token;
  };
  if (signal.aborted || !uuid.test(owner)) throw Error("Verify your account again.");
  const token = await session();
  return { header: "Bearer " + token, verify: async () => { if (await session() !== token) throw Error("Your session changed. Refresh and try again."); } };
}
