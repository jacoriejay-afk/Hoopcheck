import { timingSafeEqual } from "node:crypto";

const ref = "oibsppyngtbfaitlxlvl";
const url = "https://" + ref + ".supabase.co";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const recipientPattern = /^delivered\+[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}@resend\.dev$/;
const hex = /^[a-f0-9]{64}$/;
const timestamp = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const encoder = new TextEncoder();
const fields = [
  "p_project_ref", "p_tag", "p_provider", "p_recipient_sha256", "p_sender",
  "p_subject_sha256", "p_event_sha256", "p_event_at", "p_provider_created_at",
  "p_observed",
] as const;

const respond = (status: number) => new Response(null, {
  status,
  headers: { "Cache-Control": "no-store" },
});

async function boundedJson(request: Request) {
  const reader = request.body?.getReader();
  if (!reader) return null;
  const bytes = new Uint8Array(2048);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.length > bytes.length) {
        await reader.cancel();
        return null;
      }
      bytes.set(value, length);
      length += value.length;
    }
    return JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length)));
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

Deno.serve(async (request) => {
  const env = Deno.env;
  const now = Date.now();
  const expires = env.get("HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_EXPIRES_AT") ?? "";
  const deadline = Date.parse(expires);
  const recipient = env.get("HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_RECIPIENT") ?? "";
  const key = env.get("HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_ATTESTATION_KEY") ?? "";
  if (env.get("SUPABASE_URL") !== url ||
      env.get("HOOPCHECK_D5_SIGNED_DELIVERY_FIXTURE_ENABLED") !== "true" ||
      !recipientPattern.test(recipient) || !/^[A-Za-z0-9+/]{43}=$/.test(key) ||
      !Number.isFinite(deadline) || new Date(deadline).toISOString() !== expires ||
      deadline <= now || deadline - now > 4 * 60 * 60 * 1000) return respond(404);

  if (request.method !== "POST" || request.headers.has("authorization") ||
      request.headers.has("cookie") || request.headers.get("content-type") !== "application/json") {
    return respond(400);
  }
  const args = await boundedJson(request);
  if (!args || typeof args !== "object" || Array.isArray(args) ||
      Object.keys(args).length !== fields.length + 1 ||
      fields.some((name) => !Object.hasOwn(args, name) ||
        (name !== "p_observed" && typeof args[name] !== "string")) ||
      args.p_project_ref !== ref || !uuid.test(args.p_tag) || !uuid.test(args.p_provider) ||
      args.p_sender !== "privacy@hoopcheck.online" ||
      args.p_subject_sha256 !== "6902f1731f0afb20333d4dc12dbf6f6bddf61c7e6cb2a7bf4e720e30a8cc20ab" ||
      !hex.test(args.p_event_sha256) ||
      typeof args.p_mac !== "string" || !hex.test(args.p_mac) ||
      !timestamp.test(args.p_event_at) || !timestamp.test(args.p_provider_created_at) ||
      !Number.isSafeInteger(args.p_observed) || Math.abs(now / 1000 - args.p_observed) > 60) {
    return respond(401);
  }

  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(recipient)));
  const digestHex = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  if (args.p_recipient_sha256 !== digestHex) return respond(401);

  try {
    const decoded = atob(key);
    if (decoded.length !== 32 || btoa(decoded) !== key) return respond(404);
    const hmacKey = await crypto.subtle.importKey("raw", Uint8Array.from(decoded, (ch) => ch.charCodeAt(0)),
      { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const payload = ["hoopcheck-d5-resend-delivered-v1", ...fields.map((name) => args[name])].join("\n");
    const expected = new Uint8Array(await crypto.subtle.sign("HMAC", hmacKey, encoder.encode(payload)));
    const signature: string = args.p_mac;
    const mac = Uint8Array.from(signature.match(/../g) ?? [], (pair) => parseInt(pair, 16));
    if (!timingSafeEqual(expected, mac)) return respond(401);

    const service = env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!service) return respond(503);
    const result = await fetch(url + "/rest/v1/rpc/record_signed_account_deletion_delivery", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(2500),
      headers: { "Content-Type": "application/json", apikey: service, Authorization: "Bearer " + service },
      body: JSON.stringify(args),
    });
    if (!result.ok) return respond(503);
    const outcome = await result.json();
    return respond(outcome === "recorded" || outcome === "already" ? 204 : 503);
  } catch {
    return respond(503);
  }
});
