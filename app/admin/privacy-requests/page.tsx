"use client";

import HoopLoading from "../../../components/HoopLoading";
import { useEffect, useRef, useState } from "react";
import Logo from "../../../components/Logo";
import Link from "next/link";
import { supabase } from "../../../lib/supabase";
import { readStableMfaSession } from "../../../lib/auth/mfa-core";

type RequestStatus = "open" | "in_progress" | "waiting_on_user" | "completed" | "denied";
type PrivacyRequestEvent = {
  id: string;
  request_id: string;
  actor_id: string | null;
  event_type: "created" | "status_changed" | "assigned" | "admin_notes_changed";
  old_status: string | null;
  new_status: string | null;
  old_assigned_to: string | null;
  new_assigned_to: string | null;
  admin_notes_changed: boolean;
  created_at: string;
};

type PrivacyRequest = {
  id: string;
  requester_id: string;
  request_type: "access" | "correction" | "deletion" | "export" | "privacy_question";
  details: string;
  status: RequestStatus;
  admin_notes: string | null;
  assigned_to: string | null;
  created_at: string;
  updated_at: string;
  completed_at: string | null;
};

const requestLabels: Record<PrivacyRequest["request_type"], string> = {
  access: "Access my data",
  correction: "Correct my data",
  deletion: "Request data deletion",
  export: "Export my data",
  privacy_question: "Privacy question",
};

const statuses: { value: RequestStatus; label: string }[] = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In progress" },
  { value: "waiting_on_user", label: "Waiting on user" },
  { value: "completed", label: "Completed" },
  { value: "denied", label: "Denied" },
];

export default function AdminPrivacyRequestsPage() {
  const [rows, setRows] = useState<PrivacyRequest[]>([]);
  const [eventsByRequest, setEventsByRequest] = useState<Record<string, PrivacyRequestEvent[]>>({});
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [filter, setFilter] = useState("active");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, { status: RequestStatus; admin_notes: string }>>({});

  const requestGeneration = useRef(0);
  const saving = useRef(false);
  const sessionOwner = useRef<string | null>(null);

  function clearSensitiveState() {
    requestGeneration.current++;
    sessionOwner.current = null;
    setUserId(null);
    setRows([]);
    setEventsByRequest({});
    setDrafts({});
    setMessage("");
  }

  async function staffProof(owner: string) {
    const proof = await readStableMfaSession(supabase, owner);
    if (proof.assurance.required || proof.assurance.level !== "aal2") throw Error("Authenticator session required");
    const { data, error } = await supabase.rpc("is_current_user_admin_or_moderator").setHeader("Authorization", "Bearer " + proof.token);
    if (error || data !== true) throw Error("Staff access unavailable");
    return proof.token;
  }

  async function load() {
    const generation = ++requestGeneration.current;
    setLoading(true);
    setError("");
    setRows([]);
    setEventsByRequest({});
    setDrafts({});
    try {
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (generation !== requestGeneration.current) return;
    if (userError || !user) {
      clearSensitiveState();
      window.location.href = "/login";
      return;
    }
    const token = await staffProof(user.id);
    if (generation !== requestGeneration.current) return;
    sessionOwner.current = user.id;
    setUserId(user.id);
    if (!["active", "all", "completed"].includes(filter)) throw Error("Invalid filter");
    // No direct full-row fallback: missing or denied reviewed RPC fails closed.
    const { data, error: loadError } = await supabase.rpc("admin_list_privacy_requests", { p_filter: filter }).setHeader("Authorization", "Bearer " + token);
    if (generation !== requestGeneration.current || await staffProof(user.id) !== token || generation !== requestGeneration.current) throw Error("Staff session changed");
    if (loadError) {
      setError("Could not load privacy requests. Check the admin policy and try again.");
      setRows([]);
    } else {
      const items = (data ?? []) as PrivacyRequest[];
      if (items.length === 0) {
        setEventsByRequest({});
      } else {
        const { data: events, error: eventsError } = await supabase
          .from("privacy_request_events")
          .select("id,request_id,actor_id,event_type,old_status,new_status,old_assigned_to,new_assigned_to,admin_notes_changed,created_at")
          .in("request_id", items.map((item) => item.id))
          .setHeader("Authorization", "Bearer " + token)
          .order("created_at", { ascending: false })
          .limit(1000);
        if (generation !== requestGeneration.current || await staffProof(user.id) !== token || generation !== requestGeneration.current) throw Error("Staff session changed");
        if (eventsError) {
          setError("Requests loaded, but the audit history could not be loaded.");
          setEventsByRequest({});
        } else {
          const grouped: Record<string, PrivacyRequestEvent[]> = {};
          for (const event of (events ?? []) as PrivacyRequestEvent[]) {
            (grouped[event.request_id] ??= []).push(event);
          }
          setEventsByRequest(grouped);
        }
      }
      setRows(items);
      setDrafts((current) => {
        const next = { ...current };
        for (const item of items) {
          if (!next[item.id]) next[item.id] = { status: item.status, admin_notes: item.admin_notes ?? "" };
        }
        return next;
      });
    }
    } catch {
      if (generation === requestGeneration.current) {
        clearSensitiveState();
        setError("Could not verify staff access or load privacy requests. Sign in with an authenticator and try again.");
        setLoading(false);
      }
      return;
    }
    if (generation === requestGeneration.current) setLoading(false);
  }

  useEffect(() => {
    void load();
    return () => { requestGeneration.current++; };
  }, [filter]);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (sessionOwner.current && session?.user.id !== sessionOwner.current)) {
        clearSensitiveState();
        setLoading(false);
        window.location.href = "/login";
      }
    });
    return () => subscription.unsubscribe();
  }, []);

  async function save(row: PrivacyRequest) {
    if (!userId || saving.current || sessionOwner.current !== userId) return;
    const draft = drafts[row.id];
    if (!draft) return;
    saving.current = true;
    const generation = requestGeneration.current;
    setSavingId(row.id);
    setMessage("");
    setError("");
    let checkingAccess = true;
    let capturedToken: string | null = null;
    try {
    const {data:{user},error:authError} = await supabase.auth.getUser();
    if (generation !== requestGeneration.current) return;
    if (authError || user?.id !== userId) {
      clearSensitiveState();
      window.location.href = "/login";
      return;
    }
    const token = await staffProof(userId);
    if (generation !== requestGeneration.current) return;
    capturedToken = token;
    checkingAccess = false;
    const completed = draft.status === "completed" || draft.status === "denied";
    const { data: updated, error: updateError } = await supabase
      .from("privacy_requests")
      .update({
        status: draft.status,
        admin_notes: draft.admin_notes.trim() || null,
        assigned_to: row.assigned_to ?? userId,
        updated_at: new Date().toISOString(),
        completed_at: completed ? (row.completed_at ?? new Date().toISOString()) : null,
      })
      .eq("id", row.id)
      .eq("updated_at", row.updated_at)
      .select("id").setHeader("Authorization", "Bearer " + token);

    if (generation !== requestGeneration.current) return;
    checkingAccess = true;
    const afterToken = await staffProof(userId);
    if (generation !== requestGeneration.current) return;
    if (afterToken !== token) throw Error("Staff session changed");
    checkingAccess = false;
    if (updateError || updated?.length !== 1 || updated[0]?.id !== row.id) {
      setError("Request was not saved. Refresh to check access or a newer update before trying again.");
    } else {
      setMessage("Privacy request updated.");
      await load();
    }
    } catch {
      if (generation !== requestGeneration.current) return;
      // A failed/unconfirmed staff proof invalidates all sensitive receipts.
      // A normal mutation failure retains them only with the same fresh proof.
      let lostAccess = checkingAccess;
      if (!lostAccess) {
        try { lostAccess = !capturedToken || await staffProof(userId) !== capturedToken; }
        catch { lostAccess = true; }
      }
      if (generation !== requestGeneration.current) return;
      if (lostAccess) {
        clearSensitiveState();
        setError("Could not verify staff access. Sign in with an authenticator and try again.");
      } else {
        setError("Could not save this request. Refresh before trying again.");
      }
    } finally {
      saving.current = false;
      setSavingId(null);
    }
  }

  return (
    <main className="page-shell admin-light-shell">
      <div className="page-container">
        <header className="topbar">
          <Link href="/admin/directory" className="brand" aria-label="HoopCheck Admin"><Logo variant="full" size={30} /></Link>
          <nav className="topnav">
            <Link href="/admin/users">Users</Link>
            <Link href="/admin/support">Support</Link>
            <Link href="/privacy-center">Privacy Center</Link>
            <Link href="/dashboard">Dashboard</Link>
          </nav>
        </header>

        <section className="hero-card">
          <p className="eyebrow">ADMIN · PRIVACY</p>
          <h1>Privacy requests</h1>
          <p className="muted">Review data access, correction, deletion, and export requests. Verify the requester’s identity before disclosing or changing personal data.</p>
        </section>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", marginTop: 18 }}>
          <label htmlFor="privacy-filter">Show</label>
          <select id="privacy-filter" disabled={savingId !== null} value={filter} onChange={(e) => setFilter(e.target.value)} style={{ minWidth: 180 }}>
            <option value="active">Open and in progress</option>
            <option value="all">All requests</option>
            <option value="completed">Completed or denied</option>
          </select>
          <button className="btn dark" onClick={() => void load()} disabled={loading || savingId !== null}>Refresh</button>
        </div>

        {message && <div className="dashboard-card" role="status" style={{ marginTop: 16 }}>{message}</div>}
        {error && <div className="message error" role="alert" style={{ marginTop: 16 }}>{error}</div>}

        <section style={{ display: "grid", gap: 14, marginTop: 20 }}>
          {loading ? <HoopLoading variant="inline" label="Loading privacy requests…" /> : rows.length === 0 ? (
            <div className="dashboard-card"><h2>No requests found.</h2><p className="muted">Requests will appear here when members submit them.</p></div>
          ) : rows.map((row) => {
            const draft = drafts[row.id] ?? { status: row.status, admin_notes: row.admin_notes ?? "" };
            return (
              <article key={row.id} className="dashboard-card">
                <div style={{ display: "flex", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                  <div>
                    <p className="eyebrow">{requestLabels[row.request_type] ?? row.request_type}</p>
                    <h2 style={{ overflowWrap: "anywhere" }}>Request {row.id.slice(0, 8)}</h2>
                    <p className="muted">Requester ID: {row.requester_id}</p>
                  </div>
                  <div className="muted" style={{ fontSize: 12 }}>
                    Submitted {new Date(row.created_at).toLocaleString()}
                    {row.completed_at && <p>Closed {new Date(row.completed_at).toLocaleString()}</p>}
                  </div>
                </div>
                <p style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{row.details}</p>
                <div style={{ display: "grid", gap: 8, marginTop: 14 }}>
                  <label htmlFor={"status-" + row.id}>Status</label>
                  <select id={"status-" + row.id} value={draft.status} onChange={(e) => setDrafts((prev) => ({ ...prev, [row.id]: { ...draft, status: e.target.value as RequestStatus } }))}>
                    {statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                  <label htmlFor={"notes-" + row.id}>Workflow notes</label>
                  <textarea id={"notes-" + row.id} value={draft.admin_notes} maxLength={5000} onChange={(e) => setDrafts((prev) => ({ ...prev, [row.id]: { ...draft, admin_notes: e.target.value } }))} placeholder="Record a minimal workflow note. Do not include identity documents, credentials, or sensitive personal information." style={{ width: "100%", minHeight: 88 }} />
                  <button className="btn" disabled={savingId !== null || loading} onClick={() => void save(row)}>{savingId === row.id ? "Saving…" : "Save request"}</button>
                </div>
                <details style={{ marginTop: 14 }}>
                  <summary style={{ cursor: "pointer", fontWeight: 600 }}>Audit history ({(eventsByRequest[row.id] ?? []).length})</summary>
                  {(eventsByRequest[row.id] ?? []).length === 0 ? (
                    <p className="muted" style={{ fontSize: 12 }}>No recorded workflow events yet.</p>
                  ) : (
                    <ul style={{ display: "grid", gap: 8, paddingLeft: 20, marginTop: 10 }}>
                      {(eventsByRequest[row.id] ?? []).map((event) => {
                        const description =
                          event.event_type === "created" ? "Request submitted" :
                          event.event_type === "status_changed" ? `Status: ${event.old_status ?? "—"} → ${event.new_status ?? "—"}` :
                          event.event_type === "assigned" ? "Assignment changed" :
                          "Internal admin notes updated";
                        return (
                          <li key={event.id}>
                            <strong>{description}</strong>
                            <div className="muted" style={{ fontSize: 12 }}>
                              {new Date(event.created_at).toLocaleString()}
                              {event.actor_id ? ` · Actor ${event.actor_id.slice(0, 8)}` : " · System or unavailable actor"}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </details>
                <p className="muted" style={{ fontSize: 12, marginTop: 10 }}>Status updates track the workflow only. Marking a request completed does not automatically export data or delete an account.</p>
              </article>
            );
          })}
        </section>
      </div>
    </main>
  );
}
