import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { createAuthClient } from "../../../lib/server/supabase-auth";
import { verifyOperator } from "../../../ops/private-media-cleanup-qualification/operator-admission.mjs";
import AdminVerificationReturn from "../AdminVerificationReturn";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Private media qualification | HoopCheck",
  robots: { index: false, follow: false },
};

// Preflight only. There is deliberately no mutation endpoint or run button
// until the protected adapter, durable permit and recovery path are reviewed.
export default async function PrivateMediaQualification() {
  if (process.env.HOOPCHECK_PRIVATE_MEDIA_CLEANUP_PREFLIGHT_ENABLED !== "true" ||
      process.env.NEXT_PUBLIC_SUPABASE_URL !== "https://oibsppyngtbfaitlxlvl.supabase.co") notFound();
  const auth = await createAuthClient(true);
  const session = await auth.auth.getSession();
  const token = session.data.session?.access_token;
  const owner = session.data.session?.user.id;
  if (session.error || !token || !owner) redirect("/login?returnTo=%2Fadmin%2Fprivate-media-qualification");
  const verified = await auth.auth.getUser(token);
  if (verified.error || verified.data.user?.id !== owner) notFound();
  const claims = await auth.auth.getClaims(token);
  if (claims.error || claims.data?.claims.sub !== owner) notFound();
  if (claims.data?.claims?.aal !== "aal2") return <AdminVerificationReturn owner={owner} />;
  let admitted = false;
  try {
    const proof = await verifyOperator(auth, token);
    const latest = await auth.auth.getSession();
    admitted = !latest.error && latest.data.session?.user.id === proof.operatorId &&
      latest.data.session?.access_token === token;
  } catch { /* Fail closed. */ }
  if (!admitted) notFound();
  return <main className="page-shell"><div className="page-container">
    <section className="dashboard-card">
      <h1>Private media qualification</h1>
      <p>Operator session verified.</p>
      <p>Qualification is held until the protected Storage adapter and single-use permit are approved.</p>
    </section>
  </div></main>;
}
