import { supabase } from "./supabase";
import { sameAuthSessionToken } from "./auth/mfa-core.ts";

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
  if (session.error) throw new Error("Account verification failed");
  if (!token || !userId) {
    return null;
  }
  if (token.length > 8192 || /\s/.test(token)) throw new Error("Account verification failed");
  const user = await supabase.auth.getUser(token);
  if (user.error || user.data.user?.id !== userId) {
    throw new Error("Account verification failed");
  }
  const scope = { owner: userId, bearer: "Bearer " + token };
  await assertCurrentScope(scope);
  return scope;
}

/** Fence every sensitive request to its initiating account and auth session.
 * Token rotation within that session is tolerated; a different session is not. */
export async function assertCurrentScope(scope: VerifiedScope): Promise<void> {
  const current = await supabase.auth.getSession();
  if (current.error || current.data.session?.user.id !== scope.owner ||
      !current.data.session.access_token || !sameAuthSessionToken(scope.bearer.slice("Bearer ".length), current.data.session.access_token)) {
    throw new Error("Account verification failed");
  }
}
