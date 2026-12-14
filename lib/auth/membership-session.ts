// Classify denial states without trusting a cached user or exposing raw Auth errors.
// Only a successful server getUser response may authorize membership reads.
type AuthFailure = { name?: string; code?: string; status?: number } | null | undefined;
type AuthDecision = "verified" | "signed-out" | "expired" | "unavailable";

export function classifyMembershipAuth(user: { id: string } | null, error: AuthFailure): AuthDecision {
  if (error) {
    if (error.code === "session_not_found" || error.code === "refresh_token_not_found" || error.code === "session_expired") return "expired";
    if (error.name === "AuthSessionMissingError") return "signed-out";
    return "unavailable";
  }
  return user && typeof user.id === "string" && user.id.length > 0 ? "verified" : "signed-out";
}

const safeAuthCodes = new Set(["bad_jwt", "session_not_found", "refresh_token_not_found", "session_expired", "refresh_token_already_used", "request_timeout", "over_request_rate_limit", "unexpected_failure", "user_not_found", "user_banned"]);
export function membershipAuthDiagnostic(error: AuthFailure): string {
  if (error?.code && safeAuthCodes.has(error.code)) return error.code;
  if (error?.name === "AuthRetryableFetchError") return "auth_network";
  if (error?.name === "AuthSessionMissingError") return "auth_session_missing";
  return "auth_unclassified";
}
