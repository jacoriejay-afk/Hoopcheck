"use client";
import { useEffect, useRef, useState } from "react";
import { placementFollowUpCalendar } from "../lib/coach-placement/follow-up";

export default function CoachPlacementFollowUp({ canExport }: { canExport: () => Promise<boolean> }) {
  const [date, setDate] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const active = useRef(false);
  const exporting = useRef(false);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);
  async function download() {
    if (!date || exporting.current) return;
    exporting.current = true;
    setBusy(true);
    setMessage("");
    try {
      if (!await canExport() || !active.current) { if (active.current) setMessage("Could not confirm Premium Coach access. Refresh your membership and try again."); return; }
      const payload = placementFollowUpCalendar(date, crypto.randomUUID());
      const url = URL.createObjectURL(new Blob([payload], { type: "text/calendar;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "hoopcheck-placement-follow-up.ics";
      document.body.appendChild(link);
      try { link.click(); }
      finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
      setMessage("Calendar file prepared. Add it to your calendar to keep the date.");
    } catch {
      if (active.current) setMessage("Choose a valid date within the next year and try again.");
    } finally {
      exporting.current = false;
      if (active.current) setBusy(false);
    }
  }
  return <section className="dashboard-card" style={{ marginTop: 16 }}>
    <h2>Placement follow-up</h2>
    <p className="muted">Choose your own date to follow up. This is not a team deadline. HoopCheck does not save the date or send an alert.</p>
    <label>Follow-up date <input type="date" value={date} disabled={busy} onChange={event => { setDate(event.target.value); setMessage(""); }} /></label>
    <button type="button" className="btn btn-secondary" disabled={!date || busy} onClick={() => void download()}>Export follow-up to calendar</button>
    {message ? <p role="status">{message}</p> : null}
  </section>;
}
