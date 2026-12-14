import { sameAuthSessionToken } from "../auth/mfa-core.ts";

export function safeExternalEvidenceUrl(value: string | null): string | null {
  if (!value || value.length > 4096) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}
export function evidenceDownloadName(path: string): string {
  const extension = /\.(pdf|jpg|jpeg|png|webp)$/i.exec(path)?.[1].toLowerCase();
  return "hoopcheck-evidence." + (extension === "jpeg" ? "jpg" : extension || "bin");
}

/** A signed staff download must stay bound to the initiating auth session.
 * Token rotation within that session is tolerated; a different session is not. */
type EvidenceSession = { access_token: string; user: { id: string } };
export function sameEvidenceSession(before: EvidenceSession | null, after: EvidenceSession | null): boolean {
  return Boolean(before?.access_token && before.user.id && after && before.user.id === after.user.id && sameAuthSessionToken(before.access_token, after.access_token));
}
