import { safeOnboardingReturn } from "./onboarding-boundary";

export const GOOGLE_SIGNUP_PATH = "/signup/google";
export const GOOGLE_SIGNUP_ROLE = "hoopcheck_pending_signup";
export const GOOGLE_SIGNUP_COOKIE = "hoopcheck-google-setup";

export const GOOGLE_RETURN_COOKIE = "hoopcheck-google-return";
export const GOOGLE_RETURN_COOKIE_PATH = "/auth/callback";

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

export function googleAuthMessage(code?: string | null) {
  switch (code) {
    case "email_exists":
    case "user_already_exists":
    case "identity_already_exists":
      return "That email is already registered. Sign in with your email and password, or reset your password.";
    case "access_denied":
      return "Google sign-in was canceled. You can try again or sign in with email.";
    default:
      return "We couldn't sign you in with Google. Try again, or sign in with your email and password.";
  }
}
