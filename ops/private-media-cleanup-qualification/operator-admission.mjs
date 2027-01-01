// Server-only admission helper. Caller must construct a fresh Supabase client
// with the same bearer on all RPC requests and no persisted session.
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const deny = () => { throw Error("Operator admission held"); };
const require = value => { if (!value) deny(); };

export async function verifyOperator(client, token, now = Date.now) {
  require(typeof token === "string" && token.length <= 16384 &&
    /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token));
  const userResult = await client.auth.getUser(token);
  const user = userResult.data?.user;
  require(!userResult.error && user && typeof user.id === "string" &&
    uuid.test(user.id) && user.email_confirmed_at && !user.is_anonymous);
  const claimResult = await client.auth.getClaims(token);
  const c = claimResult.data?.claims;
  const seconds = Math.floor(now() / 1000);
  require(!claimResult.error && c && c.sub === user.id &&
    c.role === "authenticated" && c.aal === "aal2" &&
    typeof c.session_id === "string" && uuid.test(c.session_id) &&
    Number.isFinite(c.exp) && c.exp > seconds && c.is_anonymous !== true &&
    !("client_id" in c) && Array.isArray(c.amr) &&
    c.amr.some(a => a && ["password","oauth"].includes(a.method) &&
      Number.isFinite(a.timestamp) && a.timestamp <= seconds + 5 &&
      a.timestamp >= seconds - 300));
  // Both predicates must be evaluated with the verified caller's JWT.
  const rpc = name => client.rpc(name).setHeader("Authorization", "Bearer " + token);
  const [staff, owner, active] = await Promise.all([
    rpc("is_current_user_admin_or_moderator"), rpc("is_approved_claim_owner"),
    rpc("confirm_active_account_session")
  ]);
  require([staff, owner, active].every(r => !r.error && r.data === true));
  return Object.freeze({operatorId:user.id, sessionId:c.session_id});
}
