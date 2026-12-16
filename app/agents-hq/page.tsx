"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "../../lib/supabase";
import HoopLoading from "../../components/HoopLoading";
import PremiumTalentWorkbench from "../../components/PremiumTalentWorkbench";

type Role = "agent" | "scout";

/** Agent / Scout HQ is a navigation workspace, not an authorization boundary.
 * Profile and recruiting endpoints continue to enforce their own permissions.
 */
export default function AgentsHQPage() {
  const [role, setRole] = useState<Role | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
        if (!active) return;
        if (sessionError) throw sessionError;
        const initialSession = sessionData.session;
        if (!initialSession) { window.location.replace("/login?returnTo=/agents-hq"); return; }
        const owner = initialSession.user.id;
        let { data: auth, error: authError } = await supabase.auth.getUser(initialSession.access_token);
        if (authError) {
          // Recover once from a stale access token, but never let a refresh
          // silently switch the workspace to a different signed-in account.
          const refreshed = await supabase.auth.refreshSession();
          if (!active) return;
          const refreshedSession = refreshed.data.session;
          if (refreshed.error || !refreshedSession
            || refreshedSession.user.id !== owner
            || refreshedSession.access_token === initialSession.access_token) throw authError;
          const retried = await supabase.auth.getUser(refreshedSession.access_token);
          auth = retried.data;
          authError = retried.error;
        }
        if (!active) return;
        if (authError || !auth.user || auth.user.id !== owner) throw authError || new Error("Account identity changed");
        const { data, error: profileError } = await supabase.from("profiles")
          .select("account_type").eq("id", owner).maybeSingle();
        if (!active) return;
        if (profileError) throw profileError;
        if (data?.account_type !== "agent" && data?.account_type !== "scout") {
          window.location.replace("/dashboard");
          return;
        }
        setRole(data.account_type);
      } catch {
        if (active) setError("Your account could not be verified. Try again.");
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => { active = false; };
  }, []);

  if (loading) return <main className="page-shell"><div className="page-container"><HoopLoading label="Opening Agents HQ…" /></div></main>;
  if (error) return <main className="page-shell"><div className="page-container"><section className="state-card error"><h1>Agents HQ unavailable</h1><p>{error}</p><button className="btn" onClick={() => window.location.reload()}>Retry</button></section></div></main>;
  if (!role) return null;
  return <main className="page-shell hc-agents-hq-page hc-role-hq"><div className="page-container">
    <header className="hero-card">
      <p className="eyebrow">{role === "agent" ? "AGENT WORKSPACE" : "SCOUT WORKSPACE"}</p>
      <h1>Agents HQ</h1>
      <p className="muted">Discover basketball talent, research teams and manage professional connections. Player and club management controls are kept separate.</p>
    </header>
    {process.env.NEXT_PUBLIC_HOOPCHECK_PREMIUM_TALENT_WORKBENCH==="true"?<PremiumTalentWorkbench role={role}/>:null}
    <section className="hc-dashboard-grid" aria-label="Agent and scout tools">
      <article className="dashboard-card"><h2>Find players</h2><p className="muted">Search public player profiles by name and country.</p><Link className="btn" href="/players">Explore players</Link></article>
      <article className="dashboard-card"><h2>Research teams</h2><p className="muted">Explore clubs and their public profiles across leagues.</p><Link className="btn" href="/directory">Team directory</Link></article>
      <article className="dashboard-card"><h2>Connections</h2><p className="muted">Review your network and access permitted player outreach.</p><Link className="btn" href="/connections">Open connections</Link></article>
      <article className="dashboard-card"><h2>Professional directory</h2><p className="muted">Discover public agents and scouts. An identity check is distinct from professional licensing.</p><Link className="btn" href="/agents">Browse agents &amp; scouts</Link><Link className="btn" href="/agent-studio">Edit my professional showcase</Link></article>
      <article className="dashboard-card"><h2>Creator network</h2><p className="muted">Build your own opt-in creator showcase or discover basketball media and trainers.</p><Link className="btn" href="/creator-studio">Creator Studio</Link></article>
    </section>
  </div></main>;
}
