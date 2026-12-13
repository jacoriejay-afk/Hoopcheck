"use client";
import { useEffect, useRef, useState } from "react";
import { awaitAbortable } from "../apps/mobile/src/native/awaitAbortable";

import { supabase } from "../lib/supabase";
import { scopedMembershipAuthTransition, type GroupMembership } from "../lib/team-hq/scoped-group-membership.mjs";
import { validSubmissionText } from "../lib/team-hq/scoped-group-submission.mjs";
import { discardScopedGroupVideo, maxScopedVideoBytes, submitScopedGroupVideo, type ScopedVideoAttempt } from "../lib/team-hq/scoped-group-video.mjs";

const enabled = process.env.NEXT_PUBLIC_FAN_GROUP_SCOPED_VIDEO_ACCEPTED === "true";

export default function ScopedFanGroupVideoComposer({ membership }: { membership: GroupMembership }) {
  const picker = useRef<HTMLInputElement>(null);
  const [video, setVideo] = useState<File | null>(null);
  const [caption, setCaption] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState<ScopedVideoAttempt | null>(null);
  const owner = useRef(membership.userId);
  const pending = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const transition = scopedMembershipAuthTransition(event, owner.current, session?.user.id);
      owner.current = transition.owner;
      if (!transition.reset) return;
      pending.current?.abort();
      pending.current = null;
      setVideo(null);
      setCaption("");
      setMessage("");
      setBusy(false);
      setUncertain(null);
      if (picker.current) picker.current.value = "";
    });
    return () => { pending.current?.abort(); pending.current = null; subscription.unsubscribe(); };
  }, []);



  async function getSession() {
    const { data, error } = await supabase.auth.getSession();
    return !error && data.session ? { userId: data.session.user.id, token: data.session.access_token } : null;
  }

  async function discard() {
    if (!uncertain || !membership.member || owner.current !== membership.userId || pending.current) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    pending.current = controller;
    setBusy(true);
    setMessage("");
    try {
      await awaitAbortable(() => discardScopedGroupVideo({
        ...uncertain, membership, getSession, origin: window.location.origin, signal: controller.signal,
      }), controller.signal, "Discard could not be confirmed.");
      if (pending.current !== controller) return;
      setUncertain(null);
      setMessage("Upload discarded. You can try again with the selected video.");
    } catch {
      if (pending.current === controller) setMessage("Discard could not be confirmed. If processing has started, the video will follow the normal review process.");
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) { pending.current = null; setBusy(false); }
    }
  }

  async function submit() {
    if (!enabled || !membership.member || owner.current !== membership.userId || pending.current || uncertain || !video || !validSubmissionText(caption)) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage("");
    let attempt: ScopedVideoAttempt | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => { controller.abort(); reject(Error("Video upload timed out.")); }, 120000);
        }),
        (async () => {
          const bytes = await video.arrayBuffer();
          if (bytes.byteLength !== video.size || bytes.byteLength > maxScopedVideoBytes) throw Error("Invalid MP4 size");
          const digest = await crypto.subtle.digest("SHA-256", bytes);
          if (controller.signal.aborted) throw Error("Canceled");
          const sha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
          attempt = { requestId: crypto.randomUUID(), caption: caption.trim(), byteCount: bytes.byteLength, sha256 };
          await submitScopedGroupVideo({
            ...attempt, membership, bytes, origin: window.location.origin,
            signal: controller.signal,
            getSession,
            upload: async (bucket, path, token, body, signal) => {
              if (signal.aborted) return null;
              const { data, error } = await supabase.storage.from(bucket).uploadToSignedUrl(path, token, body, { contentType: "video/mp4", upsert: false, cacheControl: "0" });
              return error ? null : data;
            },
          });
        })(),
      ]);
      if (pending.current !== controller) return;
      setVideo(null);
      setCaption("");
      if (picker.current) picker.current.value = "";
      setMessage("Video source uploaded. The group has not received a published post.");
    } catch {
      if (pending.current !== controller) return;
      setUncertain(attempt);
      setMessage(attempt ? "Video upload could not be confirmed. You can discard this attempt if processing has not started." : "Video could not be prepared. Choose an MP4 and try again.");
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) { pending.current = null; setBusy(false); }
    }
  }

  if (!enabled || !membership.member) return null;
  return <section aria-label="Create video post">
    <label>MP4 video up to 50 MB <input ref={picker} type="file" accept="video/mp4" disabled={busy || !!uncertain} onChange={event => {
      const file = event.target.files?.[0];
      const valid = file?.type === "video/mp4" && file.size >= 12 && file.size <= maxScopedVideoBytes;
      setVideo(valid ? file : null);
      setMessage(file && !valid ? "Choose an MP4 up to 50 MB." : "");
    }} /></label>
    <label>Video caption <input value={caption} maxLength={2000} disabled={busy || !!uncertain} onChange={event => setCaption(event.target.value)} /></label>
    <button type="button" className="btn" disabled={busy || !!uncertain || !video || !validSubmissionText(caption)} onClick={() => void submit()}>{busy && !uncertain ? "Uploading…" : "Upload video for review"}</button>
    {uncertain && <button type="button" className="btn" disabled={busy} onClick={() => void discard()}>{busy ? "Discarding…" : "Discard unconfirmed upload"}</button>}
    <p role="status">{message}</p>
  </section>;
}
