// A hosted session URL is a short-lived credential. Pass it directly to the
// system browser only; do not render, persist, log or append parameters to it.
export function stripeHostedIdentityUrl(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 4096 || /[\\\u0000-\u0020\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.origin !== "https://verify.stripe.com" || url.username || url.password || url.hash || url.pathname === "/") return null;
    return value;
  } catch {
    return null;
  }
}
