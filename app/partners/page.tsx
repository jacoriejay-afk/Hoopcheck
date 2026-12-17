"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import SignedBusinessInquiryStatus from "../../components/SignedBusinessInquiryStatus";
import PublicBusinessInquiry from "../../components/PublicBusinessInquiry";
import { useAuthState } from "../../components/AuthProvider";
import { assertCurrentScope, verified } from "../../lib/verified-scope";
import { supabase } from "../../lib/supabase";

export default function Sponsor() {
  const { userId } = useAuthState();
  return <PartnerInquiry key={userId ?? "guest"} />;
}

function PartnerInquiry() {
  const { signedIn } = useAuthState();
  const guestInquiriesEnabled = process.env.NEXT_PUBLIC_BUSINESS_INQUIRIES_ENABLED === "true";
  const [type, setType] = useState("sponsor");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState("");
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);

  const busy = useRef<AbortController | null>(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      busy.current?.abort();
      busy.current = null;
    };
  }, []);

  async function submit() {
    if (busy.current || !signedIn) return;
    const cleanMessage = message.trim();
    if (cleanMessage.length < 10 || cleanMessage.length > 3000) {
      setSent("Please enter between 10 and 3,000 characters so we can understand your inquiry.");
      return;
    }
    const request = new AbortController();
    busy.current = request;
    const current = () => mounted.current && busy.current === request && !request.signal.aborted;
    setSaving(true);
    setSent("");
    try {
      const scope = await verified();
      if (!current()) return;
      if (!scope) {
        setSent("Please sign in before submitting. Your draft is still here.");
        return;
      }
      const { error } = await supabase.from("sponsor_inquiries").insert({
        user_id: scope.owner,
        type,
        message: cleanMessage,
      }).setHeader("Authorization", scope.bearer).abortSignal(request.signal);
      await assertCurrentScope(scope);
      if (!current()) return;
      if (error) {
        setSent("Your inquiry couldn't be confirmed. Check your connection before retrying.");
        return;
      }
      setMessage("");
      setRevision(value => value + 1);
      setSent("Thanks. Your inquiry has been submitted.");
    } catch {
      if (current()) setSent("Your inquiry couldn't be confirmed. Check your sign-in before retrying.");
    } finally {
      if (current()) {
        busy.current = null;
        setSaving(false);
      }
    }
  }

  return (
    <main className="page-shell hc-partners-page">
      <div className="page-container">
        <section className="hero-card">
          <p className="eyebrow">PARTNER WITH HOOPCHECK</p>
          <h1>Sponsor, donate, or inquire.</h1>
          <p className="muted">
            Interested in sponsoring the basketball community, supporting HoopCheck, or discussing a partnership?
          </p>
        </section>
        {guestInquiriesEnabled && !signedIn && <PublicBusinessInquiry />}
        {(!guestInquiriesEnabled || signedIn) && <section className="dashboard-card" style={{ marginTop: 18, display: "grid", gap: 12 }}>
          {!signedIn && <p role="status" className="muted">A HoopCheck account is currently required to send an inquiry. <Link href="/login?returnTo=%2Fpartners">Log in</Link> or <Link href="/signup">create an account</Link> before writing your message.</p>}
          <select value={type} onChange={(event) => setType(event.target.value)}>
            <option value="sponsor">Sponsor recommendation / partnership</option>
            <option value="donate">Donate / support</option>
            <option value="inquire">General business inquiry</option>
          </select>
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            rows={7}
            minLength={10}
            maxLength={3000}
            required
            placeholder="Tell us what you have in mind..."
          />
          <button className="btn" disabled={saving || !signedIn} onClick={() => void submit()}>{saving ? "Submitting..." : "Submit Inquiry"}</button>
          {sent && <p className="muted">{sent}</p>}
        </section>}
        {signedIn&&<SignedBusinessInquiryStatus revision={revision} />}
      </div>
    </main>
  );
}
