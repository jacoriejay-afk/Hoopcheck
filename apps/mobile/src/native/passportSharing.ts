import { passportHtml, type Passport } from "./playerPassport.ts";
export type PassportShareIO = {
  platform: string;
  timeoutMs?: number;
  identity: () => Promise<{ id: string; accountType: string } | null>;
  current: () => boolean;
  available: () => Promise<boolean>;
  print: (html: string) => Promise<string>;
  share: (uri: string) => Promise<void>;
  remove: (uri: string) => Promise<void>;
};
/** No camera, library or tracking permission is needed to share an app-created PDF. */
export async function sharePlayerPassport(pass: Passport, owner: string, io: PassportShareIO) {
  if (!["ios", "android"].includes(io.platform)) throw Error("Passport file sharing is available in the iOS and Android app.");
  const verify = async () => {
    if (!io.current()) throw Error("Export cancelled. Reopen your Passport to try again.");
    const identity = await io.identity();
    if (!identity || identity.id !== owner || identity.accountType !== "player" || !io.current()) throw Error("Verify your player account again before exporting.");
  };
  await verify();
  let available: boolean;
  try { available = await io.available(); }
  catch { throw Error("Passport sharing is unavailable in this app version."); }
  if (!available) throw Error("File sharing is unavailable on this device.");
  if (!io.current()) throw Error("Export cancelled. Reopen your Passport to try again.");
  let uri: string | undefined;
  try {
    let printed: string;
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pending = io.print(passportHtml(pass)).then(async file => {
      if (timedOut && typeof file === "string" && file.startsWith("file:///")) { await io.remove(file); }
      return file;
    });
    try {
      printed = await Promise.race([pending, new Promise<never>((_, reject) => { timer = setTimeout(() => { timedOut = true; reject(Error("timeout")); }, io.timeoutMs ?? 30000); })]);
    } catch { throw Error("Your Passport could not be prepared. Try again."); }
    finally { clearTimeout(timer); }
    if (typeof printed !== "string" || !printed.startsWith("file:///") || printed.includes("\0")) throw Error("Your Passport could not be prepared safely.");
    uri = printed;
    await verify();
    try { await io.share(uri); }
    catch { throw Error("Sharing could not complete. Your temporary Passport will be removed."); }
  } finally {
    if (uri) {
      try { await io.remove(uri); }
      catch { throw Error("The temporary Passport could not be removed. Close the app before trying again."); }
    }
  }
}

/**
 * AT-3 share links (docs/at3-passport-sharing-spec-2026-12-10.md).
 * Separate from the PDF flow above, which is unchanged. The server stores
 * only the token hash; the raw token returns exactly once, in the issue
 * response validated here, and is handed straight to the share sheet /
 * clipboard by the caller.
 */
export const passportShareLinksEnabled =
  process.env.EXPO_PUBLIC_HOOPCHECK_PASSPORT_SHARE_LINKS_ENABLED === "true";

/** Never fall back to a live origin for a share-link operation. */
export function passportShareEndpoint(origin = process.env.EXPO_PUBLIC_HOOPCHECK_API_URL) {
  if (!origin?.trim()) throw Error("Passport sharing is not configured.");
  let url: URL;
  try { url = new URL(origin.trim()); } catch { throw Error("Passport sharing is not configured."); }
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) {
    throw Error("Passport sharing is not configured.");
  }
  return url.origin + "/api/passport-share";
}
const TOKEN_SHAPE = /^[A-Za-z0-9_-]{43}$/;
const uuidShape = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

export type PassportShareLinkIO = {
  /** Authenticated fetch against the validated configured endpoint; never follow redirects. */
  request: (method: "POST" | "DELETE", body: Record<string, unknown>, endpoint: string) => Promise<{ ok: boolean; url: string; redirected: boolean; json: () => Promise<unknown> }>;
};

export type PassportShareLink = { tokenId: string; shareUrl: string; expiresAt: string };

export async function createPassportShareLink(
  io: PassportShareLinkIO, expiresInHours = 720,
): Promise<PassportShareLink> {
  if (!passportShareLinksEnabled) throw Error("Share links are unavailable in this app version.");
  if (!Number.isFinite(expiresInHours) || expiresInHours < 1 || expiresInHours > 2160) {
    throw Error("Share links expire between 1 hour and 90 days from issue.");
  }
  const endpoint = passportShareEndpoint();
  const requestedBefore = Date.now();
  const response = await io.request("POST", { expiresInHours }, endpoint);
  if (!response.ok || response.redirected || response.url !== endpoint) throw Error("Share link could not be created.");
  const data = (await response.json()) as Record<string, unknown> | null;
  const expiresMs = typeof data?.expiresAt === "string" ? Date.parse(data.expiresAt) : NaN;
  if (!data || typeof data.tokenId !== "string" || !uuidShape.test(data.tokenId)
    || typeof data.token !== "string" || !TOKEN_SHAPE.test(data.token)
    || typeof data.shareUrl !== "string" || data.shareUrl !== endpoint + "/public/" + data.token
    || !Number.isFinite(expiresMs)
    || expiresMs < requestedBefore + Math.round(expiresInHours * 3_600_000) - 60_000
    || expiresMs > requestedBefore + Math.round(expiresInHours * 3_600_000) + 60_000) {
    throw Error("Share link could not be verified. Nothing was shared.");
  }
  return { tokenId: data.tokenId, shareUrl: data.shareUrl, expiresAt: data.expiresAt as string };
}

export async function revokePassportShareLink(
  io: PassportShareLinkIO, tokenId: string,
): Promise<void> {
  if (!passportShareLinksEnabled) throw Error("Share links are unavailable in this app version.");
  if (!uuidShape.test(tokenId)) throw Error("Invalid share link.");
  const endpoint = passportShareEndpoint();
  const response = await io.request("DELETE", { tokenId }, endpoint);
  if (!response.ok || response.redirected || response.url !== endpoint) throw Error("Share link could not be revoked. Try again.");
  const data = (await response.json()) as Record<string, unknown> | null;
  if (!data || data.revoked !== true) throw Error("Share link could not be revoked. Try again.");
}
