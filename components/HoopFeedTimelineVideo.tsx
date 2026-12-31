"use client";

import { useEffect, useRef, useState } from "react";
import HoopFeedPrivateMedia from "./HoopFeedPrivateMedia";

type Entry = { element: HTMLDivElement; update: (active: boolean) => void };
const entries = new Set<Entry>();
let frame = 0;
let selected: Entry | undefined;

function updateViewport() {
  frame = 0;
  // The visual viewport follows mobile browser chrome and pinch zoom.
  const viewport = window.visualViewport;
  const top = viewport?.offsetTop ?? 0;
  const left = viewport?.offsetLeft ?? 0;
  const height = viewport?.height ?? window.innerHeight;
  const width = viewport?.width ?? window.innerWidth;
  const bottom = top + height;
  const right = left + width;
  const middle = top + height / 2;
  let winner: Entry | undefined;
  let distance = Infinity;
  if (document.visibilityState === "visible" && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
    for (const entry of entries) {
      const rect = entry.element.getBoundingClientRect();
      if (rect.bottom <= top || rect.top >= bottom || rect.right <= left || rect.left >= right) continue;
      let clipTop = top;
      let clipBottom = bottom;
      let clipLeft = left;
      let clipRight = right;
      // A video can intersect the viewport while being hidden by a nested scrollport.
      for (let parent = entry.element.parentElement; parent && parent !== document.documentElement; parent = parent.parentElement) {
        const style = window.getComputedStyle(parent);
        const clipsX = /^(auto|scroll|hidden|clip)$/.test(style.overflowX);
        const clipsY = /^(auto|scroll|hidden|clip)$/.test(style.overflowY);
        if (!clipsX && !clipsY) continue;
        const bounds = parent.getBoundingClientRect();
        if (clipsX) {
          const edge = bounds.left + parent.clientLeft;
          clipLeft = Math.max(clipLeft, edge);
          clipRight = Math.min(clipRight, edge + parent.clientWidth);
        }
        if (clipsY) {
          const edge = bounds.top + parent.clientTop;
          clipTop = Math.max(clipTop, edge);
          clipBottom = Math.min(clipBottom, edge + parent.clientHeight);
        }
      }
      const visible = Math.max(0, Math.min(rect.bottom, clipBottom) - Math.max(rect.top, clipTop));
      const visibleWidth = Math.max(0, Math.min(rect.right, clipRight) - Math.max(rect.left, clipLeft));
      const availableHeight = Math.max(0, clipBottom - clipTop);
      if (!rect.width || !rect.height || !visibleWidth || !visible || visible < Math.min(rect.height, availableHeight) * 0.5) continue;
      const candidate = Math.abs((rect.top + rect.bottom) / 2 - middle);
      if (candidate < distance) { winner = entry; distance = candidate; }
    }
  }
  if (selected === winner) return;
  const previous = selected;
  selected = winner;
  previous?.update(false);
  winner?.update(true);
}

function schedule() {
  if (!frame) frame = window.requestAnimationFrame(updateViewport);
}

function register(entry: Entry) {
  if (!entries.size) {
    window.addEventListener("scroll", schedule, { passive: true, capture: true });
    window.visualViewport?.addEventListener("scroll", schedule, { passive: true });
    window.visualViewport?.addEventListener("resize", schedule);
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
    if (selected === entry) selected = undefined;
    if (entries.size) schedule();
    else {
      window.removeEventListener("scroll", schedule, true);
      window.visualViewport?.removeEventListener("scroll", schedule);
      window.visualViewport?.removeEventListener("resize", schedule);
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
