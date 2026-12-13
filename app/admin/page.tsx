"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "../../lib/supabase";
import "./control-center.css";
import AdminAlertPreference from "./AdminAlertPreference";
import AdminSystemHealth from "./AdminSystemHealth";
import { matchesAdminAlertPreference, type AdminAlertFilter } from "../../lib/adminAlertPreferences";
import { ACTIVE_TICKET_STATUSES, PRIORITY_TICKET_LEVELS, priorityAlerts, alertDestination, type PriorityAlert } from "../../lib/adminPriorityAlerts";

const sections = [
  { title: "People & access", items: [["Users & account controls", "/admin/users"], ["Verification requests", "/admin/verification"], ["Team claims", "/admin/claims"]] },
  { title: "Content & safety", items: [["Safety center", "/admin/safety-center"], ["Reviews", "/admin/reviews"], ["Reports", "/admin/reports"], ["Profile reports", "/admin/profile-reports"], ["Comments", "/admin/comments"], ["HoopGroups", "/admin/hoopgroups"], ["Team fan feed", "/admin/team-fanfeed"], ["Story video review", "/admin/story-video-review"], ["Agent reviews", "/admin/agent-reviews"]] },
  { title: "Basketball directory", items: [["Directory dashboard", "/admin/directory"], ["Manage directory", "/admin/directory/manage"], ["Correction requests", "/admin/directory/requests"], ["Coaches", "/admin/directory/coaches"], ["Coach requests", "/admin/directory/coach-requests"], ["Relationships", "/admin/directory/relationships"], ["Team logos", "/admin/team-logos"], ["League logos", "/admin/league-logos"]] },
  { title: "Operations", items: [["Support inbox", "/admin/support"], ["Privacy requests", "/admin/privacy-requests"], ["Rights requests", "/admin/rights"], ["Business inquiries", "/admin/business-inquiries"], ["Analytics", "/admin/analytics"], ["Ambassadors", "/admin/ambassadors"]] },
];
const staffRoutes = new Set(["/admin/users", "/admin/safety-center", "/admin/support", "/admin/directory"]);
const ownerRoutes = new Set(["/admin/analytics", "/admin/ambassadors", "/admin/business-inquiries", "/admin/privacy-requests", "/admin/rights", "/admin/verification", "/admin/claims", "/admin/directory/manage", "/admin/directory/requests", "/admin/directory/coach-requests"]);
type Counts = { security: number; support: number; priority: number };
type Access = { uid: string; role: "admin" | "moderator"; owner: boolean; counts: Counts | null; alerts: PriorityAlert[] | null };

export default function AdminControlCenter() {
  const [access, setAccess] = useState<Access | null>(null);
  const [status, setStatus] = useState("Checking staff access…");
  const [query, setQuery] = useState("");
  const [revision, setRevision] = useState(0);
  const [alertFilter, setAlertFilter] = useState<AdminAlertFilter>("all");
  useEffect(() => {
    let alive = true, generation = 0;
    let authTimer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => { generation++; if (alive) { setAccess(null); setAlertFilter("all"); setStatus("Checking staff access…"); } };
    async function refresh() {
      const request = ++generation;
      const current = () => alive && generation === request;
      try {
        const session = await supabase.auth.getSession();
        const token = session.data.session?.access_token;
        if (session.error || !token) throw Error("Staff sign-in is required.");
        const header = "Bearer " + token;
        const { data: { user }, error } = await supabase.auth.getUser(token);
        if (error || !user || user.id !== session.data.session?.user.id) throw Error("Staff sign-in is required.");
        const { data: role, error: roleError } = await supabase.rpc("get_current_user_admin_role").setHeader("Authorization", header);
        if (roleError || (role !== "admin" && role !== "moderator")) throw Error("Staff access is required.");
        const ownerResult = role === "admin" ? await supabase.rpc("is_approved_claim_owner").setHeader("Authorization", header) : null;
        const owner = ownerResult?.error == null && ownerResult?.data === true;
        const base = () => supabase.from("support_tickets").select("id", { count: "exact", head: true }).in("status", ACTIVE_TICKET_STATUSES).setHeader("Authorization", header);
        const [security, support, priority, urgentRows, highRows] = await Promise.all([
          base().eq("category", "security"), base(), base().in("priority", PRIORITY_TICKET_LEVELS),
                    supabase.from("support_tickets").select("id,category,priority,status,created_at").in("status", ACTIVE_TICKET_STATUSES).eq("priority", "urgent").order("created_at", { ascending: false }).limit(30).setHeader("Authorization", header),
          supabase.from("support_tickets").select("id,category,priority,status,created_at").in("status", ACTIVE_TICKET_STATUSES).eq("priority", "high").order("created_at", { ascending: false }).limit(30).setHeader("Authorization", header),
        ]);
        const { data: { session: after }, error: afterError } = await supabase.auth.getSession();
        const roleAfter = await supabase.rpc("get_current_user_admin_role").setHeader("Authorization", header);
        if (afterError || after?.user.id !== user.id || roleAfter.error || roleAfter.data !== role) throw Error("Staff access changed.");
        const ownerAfter = owner ? await supabase.rpc("is_approved_claim_owner").setHeader("Authorization", header) : null;
        if (owner && (ownerAfter?.error || ownerAfter?.data !== true)) throw Error("Owner access changed.");
        const finalSession = await supabase.auth.getSession();
        if (finalSession.error || finalSession.data.session?.user.id !== user.id) throw Error("Staff session changed.");
        if (!current()) return;
        const counts = security.error || support.error || priority.error || security.count == null || support.count == null || priority.count == null ? null : { security: security.count, support: support.count, priority: priority.count };
        const alerts = urgentRows.error || highRows.error ? null : priorityAlerts([...(urgentRows.data ?? []), ...(highRows.data ?? [])] as PriorityAlert[]);
        setAccess({ uid:user.id, role, owner, counts, alerts });
        setStatus(counts ? "Queue counts refreshed." : "Queue counts unavailable. Refresh to retry.");
      } catch {
        if (current()) { setAccess(null); setStatus("Unable to verify staff access. Sign in again or retry."); }
      }
    }
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" || event === "SIGNED_IN" || event === "USER_UPDATED") {
        clear(); clearTimeout(authTimer);
        if (event !== "SIGNED_OUT") authTimer = setTimeout(() => { if (alive) void refresh(); }, 0);
      }
    });
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, 30000);
    const onFocus = () => { if (document.visibilityState === "visible") void refresh(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    void refresh();
    return () => { alive = false; generation++; subscription.unsubscribe(); clearTimeout(authTimer); window.clearInterval(timer); window.removeEventListener("focus", onFocus); document.removeEventListener("visibilitychange", onFocus); };
  }, [revision]);
  const canShow = (href: string) => access && (access.owner || (access.role === "admin" ? !ownerRoutes.has(href) : staffRoutes.has(href)));
  return <main className="page-shell admin-light-shell"><div className="page-container hc-admin-center">
    <header className="topbar"><Link href="/dashboard" className="brand">HOOPCHECK</Link><Link href="/dashboard">Exit admin</Link></header>
    <section className="hero-card"><p className="eyebrow">ADMIN CONTROL CENTER</p><h1>Manage HoopCheck</h1><p className="muted">Find your operational tools and review outstanding safety and support work.</p></section>
    <div className="hc-admin-toolbar"><p role="status">{status}</p><button className="btn" onClick={() => setRevision(v => v + 1)}>Refresh</button></div>
    {access && <>
      <section aria-label="Action required" className="hc-admin-grid">
        <Link className="dashboard-card hc-admin-action" href="/admin/support"><span>High-priority and urgent tickets</span><strong aria-live="polite">{access.counts?.priority ?? "—"}</strong><span>Review priority work</span></Link>
        <Link className="dashboard-card hc-admin-action" href="/admin/safety-center"><span>Open security tickets</span><strong>{access.counts?.security ?? "—"}</strong><span>Review safety queue</span></Link>
        <Link className="dashboard-card hc-admin-action" href="/admin/support"><span>Open support tickets (includes security)</span><strong>{access.counts?.support ?? "—"}</strong><span>Open support inbox</span></Link>
      </section>
      <AdminSystemHealth key={access.uid} uid={access.uid} />
      <section className="dashboard-card hc-admin-inbox" aria-labelledby="priority-inbox-title">
        <div className="hc-admin-toolbar"><h2 id="priority-inbox-title">Priority alert inbox</h2><label>Show <select value={alertFilter} onChange={e => {const v=e.target.value;if(v==="all"||v==="urgent"||v==="security"||v==="billing")setAlertFilter(v);}}><option value="all">All priority alerts</option><option value="urgent">Urgent only</option><option value="security">Security + urgent</option><option value="billing">Billing + urgent</option></select></label></div>
        <AdminAlertPreference key={access.uid} uid={access.uid} onLoaded={setAlertFilter} />
        <p className="muted">Refreshes every 30 seconds while this page is open. Reports require review; they are not findings. No private report details are shown here.</p>
        {access.alerts === null ? <p role="status">Priority alerts unavailable. Refresh to retry.</p> : <>
          {access.alerts.filter(alert => matchesAdminAlertPreference(alert,alertFilter)).map(alert => <article className="hc-admin-alert" key={alert.id}><div><strong>{alert.priority === "urgent" ? "Urgent" : "High priority"} · {alert.category.replaceAll("_", " ")}</strong><p className="muted">{alert.status.replaceAll("_", " ")} · {new Date(alert.created_at).toLocaleString()}</p></div><Link className="btn" href={alertDestination(alert.category)}>Open queue</Link></article>)}
          {!access.alerts.some(alert => matchesAdminAlertPreference(alert,alertFilter)) && <p>No matching priority alerts in the loaded queue.</p>}
          <p className="muted">Showing up to 30 urgent and 30 high-priority tickets. Open the relevant queue for full details.</p>
        </>}
      </section>
      {access.owner && <section className="dashboard-card"><h2>Owner quick controls</h2><p className="muted">Use existing protected settings and approval screens. No billing or security restrictions are bypassed.</p><div className="hc-admin-grid"><Link className="btn" href="/admin/users">Accounts, roles & membership</Link><Link className="btn" href="/admin/directory/manage">Directory settings</Link><Link className="btn" href="/admin/verification">Verification approvals</Link><Link className="btn" href="/admin/analytics">Business analytics</Link><Link className="btn" href="/admin/settings">App announcements</Link></div></section>}
      <label className="hc-admin-search">Find an admin tool<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Users, verification, reviews…" /></label>
      {sections.map(section => { const items = section.items.filter(([label, href]) => canShow(href) && label.toLowerCase().includes(query.trim().toLowerCase())); return items.length ? <section key={section.title}><h2>{section.title}</h2><div className="hc-admin-grid">{items.map(([label, href]) => <Link className="dashboard-card hc-admin-action" key={href} href={href}>{label}<span aria-hidden="true">›</span></Link>)}</div></section> : null; })}
    </>}
  </div></main>;
}
