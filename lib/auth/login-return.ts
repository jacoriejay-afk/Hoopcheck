import { safeOnboardingReturn } from "../onboarding-boundary";

export function safeLoginReturn(value: string | null, origin: string) {
  if (!value || value.length > 768) return "";
  const destination = safeOnboardingReturn(value, origin);
  const pathname = destination.split(/[?#]/, 1)[0];
  // Do not send the authenticated user back into an auth or API endpoint.
  try {
    if (/^\/(?:auth|api|login|signup|logout|reset-password|recover-password)(?:\/|$)/i.test(decodeURIComponent(pathname))) return "";
  } catch { return ""; }
  return destination;
}
