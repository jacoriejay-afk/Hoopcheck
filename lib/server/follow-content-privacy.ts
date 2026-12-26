import type { SupabaseClient } from "@supabase/supabase-js";

// This is a deny-only check, never a substitute for caller-RLS and exact
// resource ownership. Call only on an existing same-environment service client
// after the caller's exact post/ancestor/attachment proof. No missing-helper or
// provider fallback: schema and signed legacy parity must precede deployment.
export async function privacyMediaIssueAllowed(service: SupabaseClient, owner: string, legacy: boolean): Promise<boolean> {
  try {
    const result = await service.rpc("hoopcheck_media_issue_allowed", { p_owner: owner, p_legacy: legacy });
    return !result.error && result.data === true;
  } catch { return false; }
}

export function legacyFeedCarrier(bucket: string): boolean {
  return bucket !== "hoopfeed-private-images" && bucket !== "hoopfeed-private-videos";
}

export async function publicShareOwnerAllowed(service: SupabaseClient, owner: string): Promise<boolean> {
  try {
    const result = await service.rpc("hoopcheck_follow_owner_is_public", { p_owner: owner });
    return !result.error && result.data === true;
  } catch { return false; }
}

export async function reviewPrivacyAllowedIds(service: SupabaseClient, viewer: string, table: string, ids: string[]): Promise<Set<string> | null> {
  if (!ids.length) return new Set<string>();
  if (ids.length > 1000 || new Set(ids).size !== ids.length || !ids.every(id => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) return null;
  try {
    const response = await service.rpc("hoopcheck_review_privacy_allowed_ids", { p_viewer: viewer, p_kind: table, p_ids: ids });
    if (response.error || !Array.isArray(response.data) || response.data.length > ids.length) return null;
    const requested = new Set(ids);
    if (!response.data.every((id: unknown) => typeof id === "string" && requested.has(id))) return null;
    const accepted = new Set<string>(response.data);
    return accepted.size === response.data.length ? accepted : null;
  } catch { return null; }
}
