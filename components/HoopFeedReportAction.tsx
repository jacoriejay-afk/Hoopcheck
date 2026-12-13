"use client";

import { useEffect, useId, useRef, useState } from "react";
import {useLanguage} from "./LanguageProvider";
import {nativeFeatureText} from "../apps/mobile/src/native/featureCopy";
import {reportText,reportCategoryText,type ReportCopyKey} from "../lib/mobile-copy/feed-report-copy";
import { useAuthState } from "./AuthProvider";
import { supabase } from "../lib/supabase";
import { reportVisibleFeedContent, validFeedReportTarget } from "../apps/mobile/src/native/feedReport";

export default function HoopFeedReportAction({ uid, postId, authorId, commentId }: {
  uid: string; postId: string; authorId: string; commentId?: string;
}) {
  const {language}=useLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const rt=(key:ReportCopyKey)=>reportText(language,key);
  const { userId } = useAuthState();
  const inputId = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [notice, setNotice] = useState<""|"success"|"failure">("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => {
    request.current?.abort();
    request.current = null;
  }, [userId]);

  const target = { uid, postId, authorId, commentId };
  if (uid !== userId || !validFeedReportTarget(target)) return null;

  async function submit() {
    if (request.current || sent || reason.trim().length < 10) return;
    const controller = new AbortController();
    request.current = controller;
    const active = () => request.current === controller;
    const timer = setTimeout(() => controller.abort(), 15000);
    setBusy(true);
    setNotice("");
    try {
      await reportVisibleFeedContent(supabase, target, reason, controller.signal, active);
      if (!active()) return;
      setOpen(false);
      setSent(true);
      setReason("");
      setNotice("success");
    } catch {
      if (active()) setNotice("failure");
    } finally {
      clearTimeout(timer);
      if (active()) {
        request.current = null;
        setBusy(false);
      }
    }
  }

  return <div onDoubleClick={event => event.stopPropagation()}>
    <button type="button" className="hc-feed-action-pill" aria-label={rt(commentId?"comment":"post")}
      aria-expanded={open} aria-controls={inputId + "-panel"} disabled={sent || busy} onClick={() => setOpen(value => !value)}>
      {sent?rt("reported"):ft("Report")}
    </button>
    <div id={inputId + "-panel"} hidden={!open}>
      <label htmlFor={inputId}>{rt("question")}</label>
      <p>{ft("Never include passwords, verification codes or payment details.")}</p>
      <div className="actions">{["Suspected recruitment scam","Possible account impersonation","Suspicious payment request","Misleading or manipulated media","Spam or unwanted contact"].map(category=><button key={category} type="button" className="btn dark" disabled={busy} onClick={()=>setReason(old=>old.startsWith(category)?old:(category+": "+old).slice(0,500))}>{reportCategoryText(language,category)}</button>)}</div>
      <textarea id={inputId} placeholder={rt("reason")} dir="auto" rows={3} maxLength={500} value={reason} disabled={busy} onChange={event => setReason(event.target.value)} />
      <div className="actions">
        <button type="button" className="btn" disabled={busy || reason.trim().length < 10} onClick={() => void submit()}>
          {rt(busy?"submitting":"submit")}
        </button>
        <button type="button" className="btn dark" disabled={busy} onClick={() => { setOpen(false); setReason(""); }}>{ft("Cancel")}</button>
      </div>
    </div>
    {notice && <p role="status">{rt(notice)}</p>}
  </div>;
}
