"use client";

import { privacySettingsText } from "../../lib/mobile-copy/privacy-settings-copy";
import { alertDirection } from "../../lib/alerts/localized-copy";
import {useLanguage} from "../../components/LanguageProvider";
import {launchAccountText} from "../../lib/mobile-copy/launch-account-copy";
import HoopLoading from "../../components/HoopLoading";
import AccountExportJobs from "../../components/AccountExportJobs";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "../../lib/supabase";

type RequestType = "access" | "correction" | "deletion" | "export" | "privacy_question";

const labels: Record<RequestType,string> = {
  access: "Access my data",
  correction: "Correct my data",
  deletion: "Request data deletion",
  export: "Export my data",
  privacy_question: "Privacy question",
};

type PrivacyRequest = { id: string; request_type: RequestType; status: string; details: string; created_at: string };

async function verifiedPrivacyToken(owner: string) {
  const { data, error } = await supabase.auth.getSession();
  if (error || data.session?.user.id !== owner) throw Error("Account changed.");
  const token = data.session.access_token;
  const verified = await supabase.auth.getUser(token);
  if (verified.error || verified.data.user?.id !== owner) throw Error("Account changed.");
  return token;
}

export default function PrivacyCenterPage() {
  const {language,formatDate}=useLanguage();
  const router = useRouter();
  const [userId,setUserId] = useState<string|null>(null);
  const [type,setType] = useState<RequestType>("access");
  const [details,setDetails] = useState("");
  const [requests,setRequests] = useState<PrivacyRequest[] | null>(null);
  const [loading,setLoading] = useState(true);
  const [submitting,setSubmitting] = useState(false);
  const [message,setMessage] = useState("");
  const [error,setError] = useState("");
  const [uncertain,setUncertain] = useState(false);
  const [refresh,setRefresh] = useState(0);
  const inFlight = useRef(false);
  const current = useRef<{ owner: string | null; generation: number }>({ owner: null, generation: 0 });

  useEffect(() => {
    const deletionEntry = new URLSearchParams(window.location.search).get("request") === "deletion";
    if (deletionEntry) setType("deletion");
    const { data } = supabase.auth.onAuthStateChange((event, session) => {
      const owner = session?.user.id ?? null;
      if (current.current.owner !== owner || event === "SIGNED_OUT") {
        current.current = { owner, generation: current.current.generation + 1 };
        setRequests(null);
        setDetails("");
        setMessage("");
        setError("");
        setUncertain(false);
        setLoading(true);
        setUserId(owner);
      }
      if (!owner) router.replace("/login?returnTo=" + encodeURIComponent(deletionEntry ? "/privacy-center?request=deletion" : "/privacy-center"));
    });
    return () => {
      data.subscription.unsubscribe();
      current.current = { owner: null, generation: current.current.generation + 1 };
    };
  }, [router]);

  useEffect(() => {
    if (!userId) return;
    const scope = current.current;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    let live = true;
    const ownsRead = () => live && current.current === scope;
    async function load(owner: string) {
      setLoading(true);
      try {
        const token = await verifiedPrivacyToken(owner);
        if (!ownsRead()) return;
        const { data, error: requestError } = await supabase.from("privacy_requests")
          .select("id,request_type,status,details,created_at")
          .eq("requester_id", owner)
          .order("created_at", { ascending: false })
          .setHeader("Authorization", "Bearer " + token).abortSignal(controller.signal);
        if (requestError || controller.signal.aborted) throw Error("Read unavailable.");
        await verifiedPrivacyToken(owner);
        if (controller.signal.aborted) throw Error("Read unavailable.");
        if (ownsRead()) {
          setRequests(data ?? []);
          setUncertain(false);
        }
      } catch {
        if (ownsRead()) setError("We couldn't load your privacy requests. Please try again.");
      } finally {
        clearTimeout(timeout);
        if (ownsRead()) setLoading(false);
      }
    }
    void load(userId);
    return () => {
      live = false;
      clearTimeout(timeout);
      controller.abort();
    };
  }, [userId, refresh]);

  async function submit() {
    if (inFlight.current || uncertain || !userId) return;
    const scope = current.current;
    if (scope.owner !== userId) return;
    const cleanDetails = details.trim();
    if (cleanDetails.length < 10 || cleanDetails.length > 5000) {
      setError("Please describe your request in 10–5,000 characters.");
      setMessage("");
      return;
    }
    inFlight.current = true;
    setSubmitting(true);
    setError("");
    setMessage("");
    try {
      const token = await verifiedPrivacyToken(userId);
      if (current.current !== scope) return;
      const { error: insertError } = await supabase.from("privacy_requests").insert({
        requester_id: userId,
        request_type: type,
        details: cleanDetails,
      }).setHeader("Authorization", "Bearer " + token);
      if (insertError) throw insertError;
      await verifiedPrivacyToken(userId);
      if (current.current !== scope) return;
      setMessage(type === "deletion" ? "Your deletion request was submitted for review. Your account has not been deleted." : "Your privacy request was submitted for review.");
      setDetails("");
      setRefresh(value => value + 1);
    } catch {
      if (current.current === scope) {
        setUncertain(true);
        setError("Submission could not be confirmed. Refresh your requests before trying again.");
      }
    } finally {
      inFlight.current = false;
      setSubmitting(false);
    }
  }

  return <main className="hc-legal-page hc-privacy-center-page" dir={alertDirection(language)}>
    <section className="hero">
      <div className="eyebrow">{privacySettingsText(language, "eyebrow")}</div>
      <h1>{privacySettingsText(language, "title")}</h1>
      <p>Request access, correction, deletion, or a copy of personal information associated with your HoopCheck account.</p>
    </section>

    <section className="legal-content">
      <div className="legal-card">
        {message && <div className="status success">{message}</div>}
        {error && <div className="status error">{error}</div>}

        <h2>{privacySettingsText(language, "makeRequest")}</h2>
        <p>Choose the request that best describes what you need. HoopCheck may ask for reasonable information to verify your identity before completing a request.</p>

        <label htmlFor="privacy-request-type">{privacySettingsText(language, "requestType")}</label>
        <select id="privacy-request-type" value={type} onChange={e=>setType(e.target.value as RequestType)} style={{width:"100%",margin:"8px 0 16px"}}>
          {(Object.keys(labels) as RequestType[]).map(value=><option key={value} value={value}>{launchAccountText(language,value)}</option>)}
        </select>

        {type === "deletion" && <p role="note">You can submit a request for account deletion here for review. Submitting it does not immediately delete your account or cancel subscriptions. Account deletion fulfillment is not yet available through the automated workflow.</p>}
        {type === "export" && <p role="note">Submit a request for a copy of your personal data. A submitted request is not a completed export. Any available pilot downloads contain selected records only; other records may require review.</p>}
        <p>{privacySettingsText(language, "sensitive")}</p>
        <label htmlFor="privacy-request-details">{privacySettingsText(language, "details")}</label>
        <textarea id="privacy-request-details" dir="auto" value={details} onChange={e=>setDetails(e.target.value)} minLength={10} maxLength={5000} placeholder={privacySettingsText(language, "placeholder")} style={{width:"100%",minHeight:140,marginTop:8}} />
        <button className="btn" onClick={submit} disabled={submitting || uncertain || !userId}>{submitting ? "Submitting..." : privacySettingsText(language, "submit")}</button>

        {process.env.NEXT_PUBLIC_ACCOUNT_EXPORT_FULFILLMENT_ENABLED==="true"&&userId&&<AccountExportJobs key={userId} uid={userId}/>}
        <h2 style={{marginTop:36}}>{privacySettingsText(language, "yourRequests")}</h2>
        <button className="btn" disabled={!userId || loading || submitting} onClick={() => { setError(""); setRefresh(value => value + 1); }}>{privacySettingsText(language, "refresh")}</button>
        {loading ? <HoopLoading variant="inline" label={privacySettingsText(language, "loading")} /> : requests === null ? null : requests.length === 0 ? <p className="muted">{privacySettingsText(language, "empty")}</p> :
          <div>{requests.map(r=><div key={r.id} className="dashboard-card" style={{marginBottom:10}}>
            <strong>{Object.hasOwn(labels,r.request_type)?launchAccountText(language,r.request_type):r.request_type}</strong>
            <div className="muted">{formatDate(r.created_at,{dateStyle:"medium",timeStyle:"short"})} · Status: {r.status.replaceAll("_"," ")}</div>
            <p dir="auto">{r.details}</p>
          </div>)}</div>
        }

        <div className="legal-footer">
          <Link href="/privacy">Privacy Policy</Link>
          <Link href="/account">Account</Link>
          <Link href="/support">Support</Link>
        </div>
      </div>
    </section>
  </main>;
}
