"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { webPrivateStoryRepliesEnabled, privateStoryReplyClient, type AcceptedStoryReply } from "../lib/hoopfeed/private-story-reply";
import { confirmStoryReply, editStoryReply, startStoryReply, sameReplyScope, type StoryReplyDraft, type StoryReplyDraftCache, type StoryReplyScope } from "../apps/mobile/src/native/storyReplyDraft";

// Explicit source hold while production cannot execute the RPC. An env-only change cannot expose it.
const signedWebStoryRepliesAccepted: boolean = false;
export const webStoryReplyReviewEnabled = signedWebStoryRepliesAccepted && webPrivateStoryRepliesEnabled;
const client = privateStoryReplyClient(supabase, "web");

export default function HoopFeedStoryReplyComposer({ scope, cache, active, onEngagementChange }: {
  scope: StoryReplyScope; cache: StoryReplyDraftCache; active: boolean;
  onEngagementChange?: (engaged: boolean) => void;
}) {
  const { owner, author, story, expiresAt } = scope;
  const [pair, setPair] = useState<AcceptedStoryReply | null>(null), [draft, setDraft] = useState(() => cache.read(scope));
  const [busy, setBusy] = useState(false), [status, setStatus] = useState(""), [focused, setFocused] = useState(false);
  const requests = useRef<{ find: AbortController | null; write: AbortController | null; invalid: boolean }>({ find: null, write: null, invalid: false });
  const currentScope = useRef(scope), draftRef = useRef(draft), activeRef = useRef(active);
  useLayoutEffect(() => { activeRef.current = active; currentScope.current = scope; }, [active, scope]);
  function save(next: StoryReplyDraft) {
    if (!cache.save(scope, next)) { setStatus("Private draft unavailable."); return false; }
    draftRef.current = next; setDraft(next); return true;
  }
  useEffect(() => {
    const state = requests.current;
    const subscription = supabase.auth.onAuthStateChange((event, session) => {
      if (event !== "SIGNED_OUT" && session?.user.id === owner) return;
      state.invalid = true; state.find?.abort(); state.write?.abort(); cache.dropOwner(owner);
      setPair(null); setBusy(false); setStatus(""); const empty = cache.read({ owner, author, story, expiresAt }); draftRef.current = empty; setDraft(empty);
    });
    return () => subscription.data.subscription.unsubscribe();
  }, [owner, author, story, expiresAt, cache]);
  useEffect(() => {
    setPair(null); setBusy(false);
    const state = requests.current;
    if (!webStoryReplyReviewEnabled || !active || state.invalid || Date.parse(expiresAt) <= Date.now()) return;
    const ctrl = new AbortController(); state.find = ctrl;
    const projection = { owner, author, story, expiresAt };
    void client.accepted(projection, ctrl.signal).then(row => {
      if (!ctrl.signal.aborted && !state.invalid && activeRef.current && row && sameReplyScope(row, currentScope.current)) setPair(row);
    }).catch(() => { /* Without a verified exact accepted pair, no composer is shown. */ });
    return () => { ctrl.abort(); if (state.find === ctrl) state.find = null; state.write?.abort(); state.write = null; };
  }, [active, owner, author, story, expiresAt]);
  const engaged = focused || busy || draft.text.length > 0 || draft.attempt !== null;
  useEffect(() => {
    onEngagementChange?.(engaged);
    return () => onEngagementChange?.(false);
  }, [engaged, onEngagementChange]);
  async function send() {
    const state = requests.current;
    if (!webStoryReplyReviewEnabled || !pair || !activeRef.current || state.invalid || state.write || !sameReplyScope(pair, currentScope.current) || Date.parse(expiresAt) <= Date.now()) return;
    const next = startStoryReply(draftRef.current, () => crypto.randomUUID());
    const attempt = next.attempt;
    if (!attempt || !save(next)) return;
    const ctrl = new AbortController(); state.write = ctrl; setBusy(true); setStatus("");
    try {
      const receipt = await client.send(pair, attempt, ctrl.signal);
      if (ctrl.signal.aborted || state.invalid || !activeRef.current || !sameReplyScope(pair, currentScope.current) || Date.parse(expiresAt) <= Date.now()) return;
      const confirmed = confirmStoryReply(draftRef.current, receipt);
      if (confirmed !== draftRef.current && save(confirmed)) setStatus("Private reply sent.");
    } catch {
      if (!ctrl.signal.aborted && !state.invalid && activeRef.current && sameReplyScope(pair, currentScope.current)) setStatus("Reply not confirmed. Retry the same draft.");
    } finally {
      if (state.write === ctrl) { state.write = null; setBusy(false); }
    }
  }
  if (!webStoryReplyReviewEnabled || !active || !pair || !sameReplyScope(pair, scope)) return null;
  return <section aria-label="Private Story reply" style={{ display: "grid", gap: 8, width: "100%" }}>
    <div>
      <strong>Reply privately in HoopChat</strong>
      <small style={{ display: "block" }}>Only the Story author receives your reply.</small>
    </div>
    <textarea aria-label="Private Story reply" placeholder="Write a private reply"
      value={draft.text} rows={3} maxLength={2000} disabled={busy || !!draft.attempt}
      onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
      onChange={event => save(editStoryReply(draftRef.current, event.target.value))}
      style={{ width: "100%", boxSizing: "border-box", padding: 10, borderRadius: 12 }} />
    <div className="actions" style={{ gap: 6, flexWrap: "wrap" }}>
      <button type="button" className="btn" aria-label={draft.attempt ? "Retry private Story reply" : "Send private Story reply"}
        aria-busy={busy} disabled={busy || (!draft.text.trim() && !draft.attempt)} onClick={() => void send()}>
        {busy ? "Sending…" : draft.attempt ? "Retry private reply" : "Send private reply"}
      </button>
    </div>
    {status && <p role="status" style={{ margin: 0 }}>{status}</p>}
  </section>;
}
