"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import SignedBusinessInquiryStatus from "../../../components/SignedBusinessInquiryStatus";
import VerifiedAccountBoundary from "../../../components/VerifiedAccountBoundary";
import { supabase } from "../../../lib/supabase";
import { assertCurrentScope, verified } from "../../../lib/verified-scope";

const statusLabels = { new: "New", in_progress: "In progress", closed: "Closed" } as const;
type InquiryStatus = keyof typeof statusLabels;
type Inquiry = { id: string; name: string; email: string; type: string; message: string; created_at: string;
  inbox_status?: InquiryStatus; inbox_version?: number };
const statuses = Object.keys(statusLabels) as InquiryStatus[];

export default function AdminBusinessInquiriesPage() {
  return <VerifiedAccountBoundary><PrivateInbox /></VerifiedAccountBoundary>;
}

function PrivateInbox() {
  const [rows, setRows] = useState<Inquiry[]>([]);
  const [status, setStatus] = useState("Checking administrator access…");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [tracking, setTracking] = useState(false);
  const [filter, setFilter] = useState<InquiryStatus | "">("");
  const mounted = useRef(false);
  const pending = useRef<AbortController | null>(null);
  const load = useCallback(async (selected: InquiryStatus | "") => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    const current = () => mounted.current && pending.current === request && !request.signal.aborted;
    setLoading(true);
    setTracking(false);
    setStatus("");
    setRows([]);
    try {
      const scope = await verified();
      if (!current()) return;
      if (!scope) {
        setStatus("Please sign in with an administrator account to review business inquiries.");
        return;
      }
      const result = await supabase.rpc("admin_list_public_business_inquiries_v2", { p_status: selected || null, p_limit: 50 })
        .setHeader("Authorization", scope.bearer).abortSignal(request.signal);
      await assertCurrentScope(scope);
      if (!current()) return;
      if (result.error?.code === "PGRST202") {
        // Preserve the existing read-only inbox until the compatible DB rollout.
        const legacy = await supabase.rpc("admin_list_public_business_inquiries", { p_limit: 50 })
          .setHeader("Authorization", scope.bearer).abortSignal(request.signal);
        await assertCurrentScope(scope);
        if (!current()) return;
        if (legacy.error) {
          setStatus(legacy.error.code === "42501" ? "Administrator access required." : "Unable to load inquiries.");
          return;
        }
        setRows((legacy.data || []) as Inquiry[]);
        setStatus("Status tracking is unavailable. The inbox is read-only.");
        return;
      }
      if (result.error) {
        setStatus(result.error.code === "42501" ? "Administrator access required." : "Unable to load inquiries.");
        return;
      }
      setTracking(true);
      setRows((result.data || []) as Inquiry[]);
      setStatus(result.data?.length ? "" : "No inquiries match this view.");
    } catch {
      if (current()) setStatus("Unable to verify access or load inquiries. Refresh to try again.");
    } finally {
      if (current()) { pending.current = null; setLoading(false); }
    }
  }, []);

  useEffect(() => {
    mounted.current = true;
    void load("");
    return () => { mounted.current = false; pending.current?.abort(); pending.current = null; };
  }, [load]);

  async function setInquiryStatus(row: Inquiry, next: InquiryStatus) {
    if (!tracking || pending.current || next === row.inbox_status || !Number.isSafeInteger(row.inbox_version)) return;
    const request = new AbortController();
    pending.current = request;
    const current = () => mounted.current && pending.current === request && !request.signal.aborted;
    setSaving(true);
    setStatus("");
    try {
      const scope = await verified();
      if (!current()) return;
      if (!scope) throw Error("Please sign in again.");
      const { data, error } = await supabase.rpc("admin_set_public_business_inquiry_status", {
        p_id: row.id, p_expected_version: row.inbox_version, p_status: next,
      }).setHeader("Authorization", scope.bearer).abortSignal(request.signal);
      await assertCurrentScope(scope);
      if (!current()) return;
      if (error) {
        setStatus(error.code === "42501" ? "Administrator access required." : "Update not confirmed. Refresh the inbox.");
        return;
      }
      const changed = Array.isArray(data) && data.length === 1 ? data[0] : null;
      if (changed?.id !== row.id || changed?.inbox_status !== next || changed?.inbox_version !== row.inbox_version! + 1) {
        setStatus("The inquiry may have changed. Refresh before updating it again.");
        return;
      }
      setRows(items => items.flatMap(item => item.id !== row.id ? [item] :
        filter && filter !== next ? [] : [{ ...item, inbox_status: next, inbox_version: changed.inbox_version }]));
      setStatus("Inquiry status updated.");
    } catch {
      if (current()) setStatus("Update not confirmed. Refresh the inbox.");
    } finally {
      if (current()) { pending.current = null; setSaving(false); }
    }
  }

  return <main className="page-shell"><div className="page-container">
    <section className="hero-card"><p className="eyebrow">HOOPCHECK BUSINESS ADMIN</p><h1>Guest business inquiries</h1>
      <p className="muted">Private sponsorship and partnership messages. Status changes do not email the sender.</p>
      <Link href="/admin/users">Back to admin accounts</Link></section>
    <section className="dashboard-card" style={{ marginTop: 18 }}>
      <button className="btn" type="button" disabled={loading || saving} onClick={() => void load(filter)}>{loading ? "Loading…" : "Refresh inquiries"}</button>
      {(tracking || filter) && <label> Filter by status <select value={filter} disabled={loading || saving} onChange={event => {
        const value = event.target.value as InquiryStatus | "";
        setFilter(value);
        void load(value);
      }}><option value="">All inquiries</option>{statuses.map(value => <option key={value} value={value}>{statusLabels[value]}</option>)}</select></label>}
      {status && <p role="status" className="muted">{status}</p>}
      <div style={{ display: "grid", gap: 12, marginTop: 16 }}>
        {rows.map(row => <article className="card" key={row.id} style={{ overflowWrap: "anywhere" }}>
          <p className="eyebrow">{row.type} · {new Date(row.created_at).toLocaleString()}</p>
          <h2>{row.name}</h2>
          <p><a href={`mailto:${encodeURIComponent(row.email)}`}>{row.email}</a></p>
          <p style={{ whiteSpace: "pre-wrap" }}>{row.message}</p>
          {tracking && row.inbox_status && <label>Inquiry status <select value={row.inbox_status} disabled={loading || saving}
            onChange={event => void setInquiryStatus(row, event.target.value as InquiryStatus)}>
            {statuses.map(value => <option key={value} value={value}>{statusLabels[value]}</option>)}
          </select></label>}
        </article>)}
      </div>
    </section>
    <SignedBusinessInquiryStatus staff />
  </div></main>;
}
