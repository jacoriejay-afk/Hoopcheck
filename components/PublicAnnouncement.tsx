"use client";
import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { ANNOUNCEMENT_REFRESH_MS, publicAnnouncement, type Announcement } from "../lib/adminAnnouncement";
import { RUNTIME_FIELDS, parseRuntimeControls } from "../lib/adminRuntimeControls";

export default function PublicAnnouncement() {
  const [value, setValue] = useState<Announcement | null>(null);
  const [paused, setPaused] = useState(false);
  const [fanPaused, setFanPaused] = useState(false);
  useEffect(() => {
    let live = true, generation = 0;
    let pending: AbortController | undefined;
    async function refresh() {
      const current = ++generation;
      pending?.abort();
      const controller = new AbortController(); pending = controller;
      if (document.visibilityState !== "visible") { setValue(null); setPaused(false); setFanPaused(false); return; }
      const deadline = setTimeout(() => controller.abort(), 10000);
      try {
        const [announcement, runtime] = await Promise.allSettled([
          supabase.from("hc_public_announcement").select("enabled,title,body,revision").eq("id", 1).eq("enabled", true).abortSignal(controller.signal).maybeSingle(),
          supabase.from("hc_runtime_controls").select(RUNTIME_FIELDS).eq("id",1).abortSignal(controller.signal).maybeSingle(),
        ]);
        if (live && current === generation) {
          setPaused(!controller.signal.aborted && runtime.status === "fulfilled" && !runtime.value.error && parseRuntimeControls(runtime.value.data)?.feed_publication_paused === true);
          setFanPaused(!controller.signal.aborted && runtime.status === "fulfilled" && !runtime.value.error && parseRuntimeControls(runtime.value.data)?.fan_feed_publication_paused === true);
          setValue(announcement.status === "fulfilled" && !announcement.value.error && !controller.signal.aborted ? publicAnnouncement(announcement.value.data) : null);
        }
      } catch { if (live && current === generation) { setValue(null); setPaused(false); setFanPaused(false); } }
      finally { clearTimeout(deadline); }
    }
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void refresh(); }, ANNOUNCEMENT_REFRESH_MS);
    const wake = () => void refresh();
    document.addEventListener("visibilitychange", wake); window.addEventListener("focus", wake);
    void refresh();
    return () => { live = false; generation++; pending?.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", wake); window.removeEventListener("focus", wake); };
  }, []);
  return <>{paused && <aside className="dashboard-card" role="status"><strong>HoopFeed maintenance</strong><p>New posts, shares and stories are temporarily paused. Existing content remains available.</p></aside>}{fanPaused && <aside className="dashboard-card" role="status"><strong>FanFeed maintenance</strong><p>New FanFeed publications are temporarily paused.</p></aside>}{value ? <aside className="dashboard-card" aria-label="HoopCheck announcement" style={{overflowWrap:"anywhere"}}><strong>{value.title}</strong><p style={{whiteSpace:"pre-wrap",marginBottom:0}}>{value.body}</p></aside> : null}</>;
}
