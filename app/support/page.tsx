"use client";

import HoopLoading from "../../components/HoopLoading";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { createSupportSessionScope } from "../../lib/support-session-scope";
import { readWithDeadline } from "../../apps/mobile/src/native/readDeadline";
import { submitOwnedSupportTicket, correctionTicket, correctionKinds, correctionFields, correctionRecordFromQuery, correctionSubject, correctionHistoryPageSize, ownedCorrectionPage, correctionTrackingRecord, correctionTrackingStatus, type CorrectionKind, type CorrectionField } from "../../apps/mobile/src/native/dataCorrection";
import { supabase } from "../../lib/supabase";

type Ticket = {
  id: string;
  subject: string;
  category: string;
  priority: string;
  status: string;
  description: string;
  created_at: string;
};

export default function SupportPage() {
  const [tickets, setTickets] = useState<Ticket[]>([]);
  const [subject, setSubject] = useState("");
  const [category, setCategory] = useState("general");
  const [priority, setPriority] = useState("normal");
  const [description, setDescription] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [scopeActive, setScopeActive] = useState(true);
  const scopeRef = useRef(createSupportSessionScope());
  const submitLock = useRef(false);
  const [onlyCorrections,setOnlyCorrections]=useState(false),[historyPage,setHistoryPage]=useState(0),[historyMore,setHistoryMore]=useState(false);
  const loadVersion=useRef(0);
  const [correctionOpen,setCorrectionOpen]=useState(false), [kind,setKind]=useState<CorrectionKind>("teams"),[field,setField]=useState<CorrectionField>("name"),[entityId,setEntityId]=useState(""),[proposed,setProposed]=useState(""),[source,setSource]=useState("");
  function prepareCorrection(){
    if(process.env.NEXT_PUBLIC_HOOPCHECK_DATA_CORRECTION_ENABLED!=="true"||saving||!scopeRef.current.active)return;
    const ticket=correctionTicket({kind,field,entityId,correction:proposed,source});
    if(!ticket){setMessage("Check the record ID, proposed correction and optional public HTTPS evidence link.");return;}
    setSubject(ticket.subject);setCategory(ticket.category);setPriority(ticket.priority);setDescription(ticket.description);setCorrectionOpen(false);setMessage("Review the prepared ticket below and submit it for staff review. The directory has not changed.");
  }

  function invalidatePrivateScope(scope: ReturnType<typeof createSupportSessionScope>) {
    if (scopeRef.current !== scope) return;
    scope.invalidate();
    setScopeActive(false);
    loadVersion.current++;setTickets([]);setHistoryMore(false);
    setSubject("");
    setDescription("");
    setCategory("general");
    setPriority("normal");
    setCorrectionOpen(false);
    setKind("teams");
    setField("name");
    setEntityId("");
    setProposed("");
    setSource("");
    setLoading(false);
    setSaving(false);
    setMessage("Your account changed. Refresh this page before viewing or submitting private tickets.");
  }

  async function load(scope = scopeRef.current, only=onlyCorrections, page=historyPage) {
    const version=++loadVersion.current;setLoading(true);setTickets([]);setHistoryMore(false);
    try {
      const { data: { session }, error: sessionError } = await readWithDeadline(() => supabase.auth.getSession());
      if (!scope.active) return;
      if (sessionError) throw sessionError;
      if (!session) {
        window.location.href = `/login?${new URLSearchParams({ returnTo: window.location.pathname + window.location.search })}`;
        return;
      }
      if (!scope.bind(session.user.id)) {
        invalidatePrivateScope(scope);
        return;
      }
      const result = await readWithDeadline(() => {
        let query=supabase.from("support_tickets")
        .select("id,subject,category,priority,status,description,created_at,requester_id")
        .eq("requester_id", session.user.id)
        .order("created_at", { ascending: false }).order("id",{ascending:false});
        if(only)query=query.eq("category","team_request").eq("subject",correctionSubject).range(page*correctionHistoryPageSize,(page+1)*correctionHistoryPageSize);
        return query.setHeader("Authorization", "Bearer " + session.access_token);
      });
      const after = await readWithDeadline(() => supabase.auth.getSession());
      if (!scope.active) return;
      if (after.error || !scope.matches(after.data.session?.user.id)) {
        invalidatePrivateScope(scope);
        return;
      }
      if (version!==loadVersion.current) return;
      if (result.error || !Array.isArray(result.data) || result.data.some(row=>row.requester_id!==session.user.id)) throw Error("Tickets could not load");
      if(only){const validated=ownedCorrectionPage(result.data,session.user.id);if(!validated)throw Error("Invalid correction history");setTickets(validated.rows as Ticket[]);setHistoryMore(validated.more);}
      else setTickets(result.data as Ticket[]);
    } catch {
      if (scope.active&&version===loadVersion.current) {
        setTickets([]);
        setMessage("Your tickets couldn't be loaded. Please refresh and try again.");
      }
    } finally {
      if (scope.active&&version===loadVersion.current) setLoading(false);
    }
  }

  useEffect(() => {
    const scope = createSupportSessionScope();
    scopeRef.current = scope;
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!scope.observe(session?.user.id)) invalidatePrivateScope(scope);
    });
    const correction=correctionRecordFromQuery(new URLSearchParams(window.location.search));
    if(process.env.NEXT_PUBLIC_HOOPCHECK_DATA_CORRECTION_ENABLED==="true"&&correction){setKind(correction.kind);setEntityId(correction.entityId);setCorrectionOpen(true);}
    // Existing support queue handles member-submitted Reel reports until a
    // dedicated moderation table/queue is reviewed and safely released.
    const reelId = new URLSearchParams(window.location.search).get("reportReel");
    if (reelId && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(reelId)) {
      setSubject("Report a HoopFeed Reel");
      setCategory("security");
      setPriority("high");
      setDescription(`Reel: https://hoopcheck.online/feed#post-${reelId}\nReason: `);
    }
    if (new URLSearchParams(window.location.search).get("membershipCancellation") === "1") {
      setSubject("Cancel or review my HoopCheck membership");
      setCategory("billing");
      setPriority("normal");
      setDescription("Please review my membership and help cancel or remove access. My membership page does not show a linked Stripe subscription. Please confirm whether there is recurring billing and what action is required.\n");
    }
    if (new URLSearchParams(window.location.search).get("accountCompromised") === "1") {
      setSubject("Report a potentially compromised HoopCheck account");
      setCategory("security");
      setPriority("high");
      setDescription("When did you notice the issue?\nWhat unexpected activity did you observe?\nWhich recovery steps have you already tried?\nDo not include passwords, authenticator codes, recovery keys or payment details.\n");
    }
    if (new URLSearchParams(window.location.search).get("scamAlert") === "1") {
      setSubject("Report a suspicious basketball offer");
      setCategory("security");
      setPriority("high");
      setDescription("Type of offer (agent, tryout, team or other):\nWhat happened (include dates and any non-sensitive evidence links):\nWhat action, if any, have you taken?\n");
    }
    if (new URLSearchParams(window.location.search).get("agentVerification") === "1") {
      setSubject("Request professional agent or scout review");
      setCategory("verification");
      setPriority("normal");
      setDescription("My published professional showcase: https://hoopcheck.online/agents/\nAgency or organization (self-reported):\nIndependently checkable official website or contact channel:\nDescription of my affiliation and representation authority:\nPlease do not attach private identity records or banking details here.\n");
    }
    void load(scope);
    return () => { scope.invalidate(); subscription.unsubscribe(); };
  }, []);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const scope = scopeRef.current;
    if (saving || loading || submitLock.current || !scope.active) return;

    const cleanSubject = subject.trim();
    const cleanDescription = description.trim();

    // Validate the exact values that will be stored, not whitespace-padded input.
    if (cleanSubject.length < 3 || cleanSubject.length > 160) {
      setMessage("Subject must be between 3 and 160 characters after removing extra spaces.");
      return;
    }
    if (cleanDescription.length < 10 || cleanDescription.length > 5000) {
      setMessage("Please describe the issue in 10–5,000 characters. Spaces at the beginning or end don't count.");
      return;
    }

    submitLock.current = true;
    setSaving(true);
    setMessage("");

    try {
      const { data: { session }, error: sessionError } = await readWithDeadline(() => supabase.auth.getSession());
      if (!scope.active) return;
      if (sessionError || !session || !scope.matches(session.user.id)) {
        invalidatePrivateScope(scope);
        return;
      }

      const ticketId=await submitOwnedSupportTicket(session.user.id,{subject:cleanSubject,category,priority,description:cleanDescription},
        ()=>readWithDeadline(()=>supabase.auth.getSession()),
        (row,token,signal)=>supabase.from("support_tickets").insert(row).setHeader("Authorization", "Bearer " + token).select("id,requester_id").abortSignal(signal).single(),
        ()=>scope.matches(session.user.id));
      if (!scope.active) return;

      setSubject("");
      setDescription("");
      setCategory("general");
      setPriority("normal");
      setMessage("Ticket submitted. Reference: "+ticketId+". Your ticket is now in the HoopCheck support queue.");
      if(cleanSubject===correctionSubject&&category==="team_request"){setOnlyCorrections(true);setHistoryPage(0);await load(scope,true,0);}else await load(scope);
    } catch {
      if (scope.active) setMessage("Ticket submission could not be confirmed. Refresh your tickets before trying again.");
    } finally {
      submitLock.current = false;
      if (scope.active) setSaving(false);
    }
  }

  return (
    <main className="page-shell hc-support-page">
      <div className="page-container">
        <section className="hero-card">
          <div>
            <p className="eyebrow">HOOPCHECK SUPPORT</p>
            <h1>Open a support ticket.</h1>
            <p className="muted">
              Email: <a href="mailto:HoopCheck@outlook.com">HoopCheck@outlook.com</a>.
              Tickets create a trackable record for account, billing, verification,
              review, privacy, security, technical and team-directory issues.
            </p>
            <p>If you cannot sign in, contact the support email above. Never send passwords or authenticator codes.</p><p><Link href="/scam-alerts">Recognize and privately report suspicious basketball offers</Link></p>
          </div>
        </section>

        <section className="dashboard-card" style={{ marginTop: 18 }}>
          {process.env.NEXT_PUBLIC_HOOPCHECK_DATA_CORRECTION_ENABLED==="true"?<section aria-labelledby="correction-heading" style={{marginBottom:20}}><h2 id="correction-heading">Data Correction Center</h2><p>Suggest a correction to a team or league record for private staff review. Do not include private documents, credentials or signed links.</p><button type="button" className="btn" aria-expanded={correctionOpen} onClick={()=>setCorrectionOpen(v=>!v)}>{correctionOpen?"Hide correction form":"Suggest a correction"}</button>
          {correctionOpen?<div className="signup-form"><label>Record type<select value={kind} onChange={e=>setKind(e.target.value as CorrectionKind)}>{correctionKinds.map(value=><option key={value}>{value}</option>)}</select></label><label>Record UUID<input value={entityId} maxLength={36} onChange={e=>setEntityId(e.target.value)}/></label><label>Field<select value={field} onChange={e=>setField(e.target.value as CorrectionField)}>{correctionFields.map(value=><option key={value}>{value}</option>)}</select></label><label>Proposed correction<textarea value={proposed} maxLength={1000} onChange={e=>setProposed(e.target.value)}/></label><label>Optional public evidence URL<input type="url" value={source} maxLength={500} onChange={e=>setSource(e.target.value)}/></label><button type="button" className="btn" onClick={prepareCorrection}>Prepare correction ticket</button></div>:null}</section>:null}
          <p className="eyebrow">NEW TICKET</p>
          <form onSubmit={submit} className="signup-form">
            <label>
              Subject
              <input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                minLength={3}
                maxLength={160}
                required
              />
            </label>
            <div className="signup-two-col">
              <label>
                Category
                <select value={category} onChange={(e) => setCategory(e.target.value)}>
                  {["account", "billing", "verification", "review", "privacy", "security", "technical", "team_request", "general"].map((x) => (
                    <option key={x} value={x}>{x.replace("_", " ")}</option>
                  ))}
                </select>
              </label>
              <label>
                Priority
                <select value={priority} onChange={(e) => setPriority(e.target.value)}>
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="high">High</option>
                  <option value="urgent">Urgent</option>
                </select>
              </label>
            </div>
            <label>
              Describe the issue
              <textarea
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                minLength={10}
                maxLength={5000}
                rows={7}
                required
              />
            </label>
            {message && <div className="message" role="status" aria-live="polite">{message}</div>}
            <button className="btn" disabled={saving || loading || !scopeActive}>
              {saving ? "Submitting..." : "Submit Ticket"}
            </button>
          </form>
        </section>

        <section className="dashboard-card" style={{ marginTop: 18 }}>
          <p className="eyebrow">MY TICKETS</p>
          <div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button className="btn" type="button" disabled={loading||saving||!scopeActive} aria-pressed={!onlyCorrections} onClick={()=>{setOnlyCorrections(false);setHistoryPage(0);void load(scopeRef.current,false,0);}}>All tickets</button><button className="btn" type="button" disabled={loading||saving||!scopeActive} aria-pressed={onlyCorrections} onClick={()=>{setOnlyCorrections(true);setHistoryPage(0);void load(scopeRef.current,true,0);}}>My directory corrections</button><button className="btn" type="button" disabled={loading||saving||!scopeActive} onClick={()=>void load()}>Refresh tickets</button></div>
          {onlyCorrections?<p>Track private requests. A resolved or closed ticket does not by itself establish that a directory record changed.</p>:null}
          {loading ? (
            <HoopLoading variant="inline" label="Loading..." />
          ) : tickets.length === 0 ? (
            <p className="muted">{onlyCorrections?"No directory corrections on this page.":"No tickets yet."}</p>
          ) : (
            <div className="grid" style={{ padding: "10px 0 0" }}>
              {tickets.map((ticket) => {const record=onlyCorrections?correctionTrackingRecord(ticket):null;return (
                <article className="card" key={ticket.id}>
                  <div className="eyebrow">{onlyCorrections?correctionTrackingStatus(ticket.status):ticket.status} · {ticket.priority}</div>
                  <h3>{ticket.subject}</h3>
                  <p className="muted">{ticket.category}</p>
                  {onlyCorrections?<><p>Ticket reference: {ticket.id}</p>{record?<p><Link href={record.path}>Open directory record</Link> · Field: {record.field}</p>:<p>Unstructured correction request.</p>}</>:null}<p>{ticket.description}</p>
                  <small className="muted">{new Date(ticket.created_at).toLocaleString()}</small>
                </article>
              );})}
            </div>
          )}
          {onlyCorrections&&!loading?<nav aria-label="Correction history pages"><button className="btn" disabled={historyPage===0||saving||!scopeActive} onClick={()=>{const page=historyPage-1;setHistoryPage(page);void load(scopeRef.current,true,page);}}>Previous corrections</button><span> Page {historyPage+1} </span><button className="btn" disabled={!historyMore||saving||!scopeActive} onClick={()=>{const page=historyPage+1;setHistoryPage(page);void load(scopeRef.current,true,page);}}>Next corrections</button></nav>:null}
        </section>
      </div>
    </main>
  );
}
