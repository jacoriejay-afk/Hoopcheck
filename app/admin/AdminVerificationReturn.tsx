"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useMfaSession } from "../../components/MfaSession";

export default function AdminVerificationReturn({ owner }: { owner: string }) {
  const router = useRouter();
  const security = useMfaSession();
  const requested = useRef(false);
  const verified = security.phase === "ready" && security.owner === owner &&
    security.state?.owner === owner && !security.state.required && security.state.level === "aal2";

  useEffect(() => {
    if (!verified || requested.current) return;
    requested.current = true;
    router.refresh();
  }, [verified, router]);

  return <main className="page-shell"><section className="page-container">
    <h1>Verify your staff sign-in</h1>
    <p role="status">{verified ? "Checking access to Admin Control Center…" : "Complete the authenticator challenge to continue."}</p>
    {verified ? <button className="btn" onClick={() => router.refresh()}>Check administration access</button> : null}
  </section></main>;
}
