import { supabase } from "./supabase";

export type VerifiedScope = {
  owner: string;
  bearer: string;
};

// Mirrors the verification used by components/WatchButton.tsx: the session
// token is only trusted after getUser confirms the same user id. Returns
// null when signed out and throws when the account check fails.
export async function verified(): Promise<VerifiedScope | null> {
  const session = await supabase.auth.getSession();
  const token = session.data.session?.access_token;
  const userId = session.data.session?.user.id;
  if (!token || !userId) {
    return null;
  }
  const user = await supabase.auth.getUser(token);
  if (user.error || user.data.user?.id !== userId) {
    throw new Error("Account verification failed");
  }
  return { owner: userId, bearer: "Bearer " + token };
}
