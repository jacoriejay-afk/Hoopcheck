"use client";

import { useEffect, useRef, useState } from "react";
import HoopFeedPrivateMedia from "./HoopFeedPrivateMedia";

type Entry = { element: HTMLDivElement; update: (active: boolean) => void };
const entries = new Set<Entry>();
let frame = 0;

function updateViewport() {
  frame = 0;
  const middle = window.innerHeight / 2;
  let winner: Entry | undefined;
  let distance = Infinity;
  if (document.visibilityState === "visible" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    for (const entry of entries) {
      const rect = entry.element.getBoundingClientRect();
      const visible = Math.max(0, Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0));
      if (!rect.width || !rect.height || visible < Math.min(rect.height, window.innerHeight) * 0.5) continue;
      const candidate = Math.abs((rect.top + rect.bottom) / 2 - middle);
      if (candidate < distance) { winner = entry; distance = candidate; }
    }
  }
  for (const entry of entries) entry.update(entry === winner);
}

function schedule() {
  if (!frame) frame = window.requestAnimationFrame(updateViewport);
}

function register(entry: Entry) {
  if (!entries.size) {
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    document.addEventListener("visibilitychange", schedule);
    window.matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", schedule);
  }
  entries.add(entry);
  const resize = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(schedule);
  resize?.observe(entry.element);
  schedule();
  return () => {
    resize?.disconnect();
    entries.delete(entry);
    if (entries.size) schedule();
    else {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      document.removeEventListener("visibilitychange", schedule);
      window.matchMedia("(prefers-reduced-motion: reduce)").removeEventListener("change", schedule);
      if (frame) window.cancelAnimationFrame(frame);
      frame = 0;
    }
  };
}

/** Only the most central visible Feed video autoplays. Native controls remain available. */
export function HoopFeedTimelineVideo({ postId, reference }: { postId: string; reference: string }) {
  const element = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (!element.current) return;
    return register({ element: element.current, update: setPlaying });
  }, [postId, reference]);
  return <div ref={element} className="hc-feed-timeline-video" style={{ minHeight: 120 }}>
    <HoopFeedPrivateMedia postId={postId} reference={reference} kind="video" className="hc-feed-post-image" autoplay={playing} loop />
  </div>;
}
