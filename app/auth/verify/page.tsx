"use client";
import { useEffect } from "react";
import HoopLoading from "../../../components/HoopLoading";
import { useMfaSession } from "../../../components/MfaSession";
export default function VerifyPage() {
  const security = useMfaSession();
  useEffect(() => {
    if (security.phase !== "ready" || !security.owner) return;
    const target = new URLSearchParams(window.location.search).get("returnTo") || "/dashboard";
    const valid = /^\/(?!\/)/.test(target) && !/[\\\u0000-\u001f]/.test(target) && !/^\/(?:auth|login|signup)(?:[/?#]|$)/i.test(target);
    window.location.replace(valid ? target : "/dashboard");
  }, [security.phase, security.owner]);
  return <main className="page-shell hc-entry-setup"><section className="hc-security-page hc-entry-verification"><h1>Finish signing in</h1>{security.owner ? <HoopLoading label="Verifying your account…" variant="inline" /> : <><p>Sign in to continue.</p><a className="btn" href="/login">Return to sign in</a></>}</section></main>;
}
