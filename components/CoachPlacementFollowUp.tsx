"use client";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "./LanguageProvider";
import { coachFollowUpText, placementFollowUpCalendar } from "../lib/coach-placement/follow-up";

export default function CoachPlacementFollowUp({ canExport }: { canExport: () => Promise<boolean> }) {
  const { language } = useLanguage();
  const copy = (key: Parameters<typeof coachFollowUpText>[1]) => coachFollowUpText(language, key);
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
      if (!await canExport() || !active.current) { if (active.current) setMessage(copy("accessError")); return; }
      const payload = placementFollowUpCalendar(date, crypto.randomUUID());
      const url = URL.createObjectURL(new Blob([payload], { type: "text/calendar;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "hoopcheck-placement-follow-up.ics";
      document.body.appendChild(link);
      try { link.click(); }
      finally { link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000); }
      setMessage(copy("prepared"));
    } catch {
      if (active.current) setMessage(copy("dateError"));
    } finally {
      exporting.current = false;
      if (active.current) setBusy(false);
    }
  }
  return <section className="dashboard-card" style={{ marginTop: 16 }}>
    <h2>{copy("title")}</h2>
    <p className="muted">{copy("description")}</p>
    <label>{copy("date")} <input type="date" value={date} disabled={busy} onChange={event => { setDate(event.target.value); setMessage(""); }} /></label>
    <button type="button" className="btn btn-secondary" disabled={!date || busy} onClick={() => void download()}>{copy("export")}</button>
    {message ? <p role="status">{message}</p> : null}
  </section>;
}
