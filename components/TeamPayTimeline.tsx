"use client";
import { getEffectiveMembership } from "../lib/billing/client-membership";


import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { getHoopCheckEntitlements } from "../lib/membership-tier";

import {parsePayHistory,type PayMonth} from "../lib/pre-sign/pay-history";
const options = [
  { value: "on_time", label: "On time" },
  { value: "late", label: "Late" },
  { value: "missing", label: "Missing" },
] as const;
function monthLabel(month: string) {
  return new Date(month + "T00:00:00Z").toLocaleDateString("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
}
export default function TeamPayTimeline({ teamId }: { teamId: string }) {
  const [sessionScope,setSessionScope]=useState({token:"",revision:0});
  useEffect(()=>{
    const {data}=supabase.auth.onAuthStateChange((_event,session)=>{const token=session?.access_token??"";setSessionScope(previous=>previous.token===token?previous:{token,revision:previous.revision+1});});
    return ()=>data.subscription.unsubscribe();
  },[]);
  return sessionScope.token?<PayReports key={teamId+":"+sessionScope.revision} teamId={teamId} token={sessionScope.token}/>:<p>Sign in to view payment history.</p>;
}
function PayReports({teamId,token}:{teamId:string;token:string}){
  const [months, setMonths] = useState<PayMonth[]|null>(null);
  const [readError,setReadError]=useState("");
  const request=useRef<AbortController|null>(null);
  const [selectedMonth, setSelectedMonth] = useState("");
  const [status, setStatus] = useState<"on_time" | "late" | "missing">("on_time");
  const [canSubmit, setCanSubmit] = useState(false);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const refresh = useCallback(async () => {
    request.current?.abort();
    const controller=new AbortController(); request.current=controller;
    const timer=setTimeout(()=>controller.abort(),15000);
    setMonths(null);setReadError("");
    try {
      const response=await fetch("/api/team-pay-checkins?teamId="+encodeURIComponent(teamId),{
        headers:{Authorization:"Bearer "+token},cache:"no-store",redirect:"error",signal:controller.signal,
      });
      if(!response.ok)throw Error(response.status===403?"Payment reports are unavailable for this account.":"Payment reports could not be loaded.");
      const rows=parsePayHistory(await response.json());
      if(request.current===controller)setMonths(rows);
    } catch(error) {
      if(request.current===controller)setReadError(error instanceof Error&&error.message==="Payment reports are unavailable for this account."?error.message:"Payment reports could not be loaded.");
    } finally {clearTimeout(timer);}
  }, [teamId,token]);
  useEffect(()=>()=>{request.current?.abort();request.current=null;},[]);
  useEffect(() => {
    void refresh();
    void (async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session?.access_token!==token) return;
      const [{ data: profile }, { data: subscription }] = await Promise.all([
        supabase.from("profiles").select("account_type,player_verified").eq("id", session.user.id).maybeSingle(),
        getEffectiveMembership(session.user.id),
      ]);
      const entitlements = getHoopCheckEntitlements({
        accountType: profile?.account_type,
        subscription,
        playerVerified: profile?.player_verified === true,
      });
      if (!entitlements.canSubmitPayCheckIn) return;
      const { data: eligible } = await supabase.rpc("can_user_review_team", { p_user_id: session.user.id, p_team_id: teamId });
      if (eligible === true) {
        setCanSubmit(true);
        const now = new Date();
        setSelectedMonth(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString().slice(0, 10));
      }
    })();
  }, [teamId, token, refresh]);
  async function submit(chosenStatus: "on_time" | "late" | "missing" = status) {
    if(busy)return;
    setBusy(true); setMessage("");
    try {
    const { data: { session } } = await supabase.auth.getSession();
    if (session?.access_token!==token) { setMessage("Sign in to submit a check-in."); setBusy(false); return; }
    const response = await fetch("/api/team-pay-checkins", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + session.access_token },
      body: JSON.stringify({ teamId, month: selectedMonth, status: chosenStatus }),
    });
    const result = await response.json().catch(() => ({}));
    setMessage(response.ok ? "Check-in recorded anonymously." : (result.error || "Unable to submit check-in."));
    if (response.ok) await refresh();
    } catch {setMessage("Check-in could not be confirmed. Reload the reports before retrying.");}
    finally {setBusy(false);}
  }
  return <section className="hero hc-team-pay-timeline">
    <div className="eyebrow">PAY TRANSPARENCY</div>
    <h2>Monthly pay check-ins</h2>
    <p className="muted">Anonymous aggregate reports from verified players who played for this team. A month appears only after at least 3 check-ins. Individual submissions are never shown.</p>
    {readError?<div role="alert">{readError} <button type="button" onClick={()=>void refresh()}>Reload payment reports</button></div>:months===null?<p role="status">Loading payment reports…</p>:months.length ? <div className="hc-pay-month-strip" aria-label="Monthly aggregated pay reports" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, marginTop: 16 }}>
      {months.map(item => <article className="card hc-pay-month" key={item.month} style={{ minWidth: 0, padding: 16 }}>
        <h3>{monthLabel(item.month)}</h3><p className="muted">{item.total} anonymous check-ins</p>
        <div className="hc-pay-counts" style={{ display: "grid", gap: 8 }}>
          <span><strong>{item.on_time}</strong> on time</span>
          <span><strong>{item.late}</strong> late</span>
          <span><strong>{item.missing}</strong> missing</span>
        </div>
      </article>)}
    </div> : <p className="muted">No month has enough check-ins to display yet.</p>}
    {canSubmit && <div className="card hc-pay-checkin-form">
      <h3>Log your pay status</h3>
      <p className="muted">One check-in per team per month. Your individual answer is private and never displayed.</p>
      <label htmlFor={"pay-month-" + teamId}>Month</label>
      <input id={"pay-month-" + teamId} type="month" value={selectedMonth.slice(0, 7)} onChange={e => setSelectedMonth(e.target.value + "-01")} />
      <div className="hc-pay-status-options" style={{ display: "flex", flexWrap: "wrap", gap: 8, margin: "12px 0" }}>{options.map(option => <button key={option.value} type="button" aria-pressed={status === option.value} className={status === option.value ? "btn" : "btn dark"} disabled={busy || !selectedMonth} onClick={() => { setStatus(option.value); void submit(option.value); }}>{option.label}</button>)}</div>
      <p className="muted">Tap a status to submit your check-in immediately.</p>{busy && <p role="status">Submitting…</p>}
      {message && <p role="status" aria-live="polite">{message}</p>}
    </div>}
  </section>;
}
