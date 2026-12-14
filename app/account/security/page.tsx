"use client";
import { accountStatusText, securityFailureStatus, type AccountStatusKey } from "../../../lib/mobile-copy/account-status-copy";
import { normalizeMfaEntry } from "../../../lib/auth/normalize-mfa-entry";
import { useEffect, useRef, useState } from "react";
import { accountSecurityText } from "../../../lib/mobile-copy/account-security-copy";
import { alertDirection } from "../../../lib/alerts/localized-copy";
import { useLanguage } from "../../../components/LanguageProvider";
import Link from "next/link";
import Image from "next/image";
import { useMfaSession } from "../../../components/MfaSession";
import { supabase, supabaseUrl, supabaseKey } from "../../../lib/supabase";
import { enrollTotp, cancelTotpEnrollment, removeTotp, verifyTotp, revokeOtherSessions } from "../../../lib/auth/mfa-core";
type Setup = { id: string; qr: string; secret: string };
export default function SecurityPage() {
  const security = useMfaSession();
  return security.owner ? <SecuritySettings key={security.owner} owner={security.owner} /> : <section className="hc-security-page"><h1>Account security</h1><Link href="/login">Sign in to manage security</Link></section>;
}
function SecuritySettings({ owner }: { owner: string }) {
  const { language } = useLanguage();
  const ft = (label: Parameters<typeof accountSecurityText>[1]) => accountSecurityText(language, label);
  const security = useMfaSession(); const factors = security.state?.factors ?? []; const verified = factors.filter(factor => factor.verified && factor.type === "totp"); const incomplete = factors.filter(factor => !factor.verified && factor.type === "totp");
  const [name, setName] = useState("HoopCheck authenticator"); const [setup, setSetup] = useState<Setup | null>(null); const [showSecret, setShowSecret] = useState(false);
  const [code, setCode] = useState(""); const [remove, setRemove] = useState(""); const [verifyWith, setVerifyWith] = useState(""); const [confirmDisable, setConfirmDisable] = useState(false);
  const [busy, setBusy] = useState(false); const pending = busy || security.phase !== "ready"; const [message, setMessage] = useState(""); const [status, setStatus] = useState<AccountStatusKey | null>(null); const active = useRef(true); const working = useRef(false); const visibilityEpoch = useRef(0);
  useEffect(() => {
    active.current = true;
    const clear = () => { if (document.visibilityState !== "visible") { visibilityEpoch.current++; setCode(""); setShowSecret(false); setSetup(current => current ? { ...current, qr: "", secret: "" } : null); } };
    document.addEventListener("visibilitychange", clear);
    return () => { active.current = false; document.removeEventListener("visibilitychange", clear); };
  }, []);
  async function action(kind: "enroll" | "verify" | "cancel" | "remove", factorId = "") {
    if (working.current || security.phase !== "ready") return; working.current = true; setBusy(true); setMessage(""); setStatus(null); const input = code; const enrollmentEpoch = visibilityEpoch.current; setCode("");
    try {
      if (kind === "enroll") { const result = await enrollTotp(supabase, owner, name); if (active.current) { setSetup(visibilityEpoch.current === enrollmentEpoch && document.visibilityState === "visible" ? result : { ...result, qr: "", secret: "" }); setShowSecret(false); } }
      if (kind === "verify" && setup) { await verifyTotp(supabase, owner, setup.id, input); if (active.current) { setSetup(null); setShowSecret(false); setMessage("Authenticator enabled. Add a backup on another device for recovery."); } security.retry(); }
      if (kind === "cancel") { await cancelTotpEnrollment(supabase, owner, factorId || setup?.id || ""); if (active.current) { setSetup(null); setShowSecret(false); setMessage("Incomplete setup cancelled."); } security.retry(); }
      if (kind === "remove") { await removeTotp(supabase, owner, remove, verifyWith, input, confirmDisable); if (active.current) { setRemove(""); setConfirmDisable(false); setMessage("Authenticator removed. Security settings refreshed."); } security.retry(); }
    } catch (error) { if (active.current) setStatus(securityFailureStatus(error)); }
    finally { if (active.current) { working.current = false; setBusy(false); } }
  }
  const [confirmSessions, setConfirmSessions] = useState(false);
  async function signOutOthers() {
    if (!confirmSessions || working.current || security.phase !== "ready" || security.state?.required) return;
    working.current = true; setBusy(true); setMessage(""); setStatus(null); setConfirmSessions(false);
    try { await revokeOtherSessions(supabase, owner, supabaseUrl, supabaseKey); if (active.current) setMessage("Other refresh sessions revoked. Existing access tokens may remain valid until they expire."); }
    catch { if (active.current) setMessage("Other sessions could not be confirmed as revoked. Verify your account and try again."); }
    finally { if (active.current) { working.current = false; setBusy(false); } }
  }
  const codeInput = <><label htmlFor="security-code">{ft("Six-digit authenticator code")}</label><input id="security-code" dir="ltr" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} disabled={pending} onChange={event => setCode(normalizeMfaEntry(event.target.value))} /></>;
  return <section className="hc-security-page" dir={alertDirection(language)}><Link href="/account">{ft("Back to account")}</Link><h1>{ft("Two-factor authentication")}</h1>
    <p>Protect password and Google sign-ins with an authenticator app. Register a backup authenticator on another device for recovery. Password reset does not bypass this protection.</p>
    <p>{verified.length ? `${verified.length} verified authenticator${verified.length === 1 ? "" : "s"}` : ft("No authenticator enabled")}</p>
    <p>{security.state?.level === "aal2" ? "This session has completed two-factor verification." : "This session has not completed two-factor verification."}</p>
    <p>Enrollment alone does not prove that every server action is protected. Access-policy verification remains required.</p>
    {!setup && !remove && !incomplete.length ? <div className="hc-security-actions"><label htmlFor="security-device-name">{ft("Authenticator device name")}</label><input id="security-device-name" value={name} maxLength={50} disabled={pending} onChange={event => setName(event.target.value)} /><button className="btn" disabled={pending || !name.trim()} onClick={() => void action("enroll")}>{verified.length ? ft("Add backup authenticator") : ft("Set up authenticator")}</button><p>{ft("Use a different device name for each authenticator.")}</p></div> : null}
    {setup ? <div className="hc-security-actions">{setup.qr ? <><p>{ft("Scan this QR code with your authenticator, then enter a current six-digit code.")}</p><p>On the same device, show and copy the setup key into your authenticator app. Return here to enter the code.</p>{/* Auth supplies the data-image URI; never render untrusted SVG markup. */}
      <Image unoptimized className="hc-security-qr" src={setup.qr} width={220} height={220} alt="Authenticator setup QR code" referrerPolicy="no-referrer" /><button className="btn btn-secondary" disabled={pending} onClick={() => setShowSecret(value => !value)}>{showSecret ? ft("Hide setup key") : ft("Show setup key")}</button>{showSecret ? <code dir="ltr">{setup.secret}</code> : null}</> : <p>The setup key was cleared for your security. If you added it to your authenticator app, enter its current six-digit code below. If not, cancel and start again.</p>}{codeInput}<button className="btn" disabled={pending || code.length !== 6} onClick={() => void action("verify")}>{ft("Verify and enable authenticator")}</button><button className="btn btn-secondary" disabled={pending} onClick={() => void action("cancel")}>{ft("Cancel incomplete setup")}</button></div> : null}
    {!setup && !remove ? factors.map(factor => <div className="hc-security-factor" key={factor.id}><strong>{factor.name}</strong><p>{factor.verified ? "Verified" : ft("Setup incomplete")}</p>{factor.type === "totp" ? <>{!factor.verified ? <button className="btn" disabled={pending} onClick={() => { setCode(""); setShowSecret(false); setSetup({ id: factor.id, qr: "", secret: "" }); }}>Resume setup</button> : null}<button className="btn btn-secondary" disabled={pending} onClick={() => { if (factor.verified) { setRemove(factor.id); setCode(""); setVerifyWith(verified[0]?.id ?? ""); } else void action("cancel", factor.id); }}>{factor.verified ? `Remove ${factor.name}` : `Cancel setup for ${factor.name}`}</button></> : <p>Keep this verification method until it can be managed securely.</p>}</div>) : null}
    {remove ? <div className="hc-security-actions"><p>{ft("Verify using a current code from a registered authenticator before removing this device.")}</p><label htmlFor="security-verify-with">Verify removal with</label><select id="security-verify-with" disabled={pending} value={verifyWith} onChange={event => { setVerifyWith(event.target.value); setCode(""); }}>{verified.map(factor => <option key={factor.id} value={factor.id}>{factor.name}</option>)}</select>{codeInput}{factors.filter(factor => factor.verified).length === 1 ? <label><input type="checkbox" checked={confirmDisable} disabled={pending} onChange={event => setConfirmDisable(event.target.checked)} /> {ft("I understand this disables two-factor protection.")}</label> : null}<button className="btn" disabled={pending || code.length !== 6} onClick={() => void action("remove")}>{ft("Verify and remove authenticator")}</button><button className="btn btn-secondary" disabled={pending} onClick={() => { setRemove(""); setCode(""); setConfirmDisable(false); }}>{ft("Keep authenticator")}</button></div> : null}
    <div className="hc-security-actions"><h2>Other devices</h2><p>Revoke refresh sessions on other devices without signing out this one. Existing access tokens may remain valid until expiration.</p><label><input type="checkbox" checked={confirmSessions} disabled={pending} onChange={event => setConfirmSessions(event.target.checked)} /> Confirm sign-out of other sessions.</label><button className="btn btn-secondary" disabled={pending || !confirmSessions || !!security.state?.required} onClick={() => void signOutOthers()}>Sign out other sessions</button><Link href="/support?accountCompromised=1">Report a compromised account</Link></div>
    <button className="btn btn-secondary" disabled={pending} onClick={() => { setSetup(null); setShowSecret(false); setCode(""); security.retry(); }}>{ft("Refresh security settings")}</button>{busy ? <p>{ft("Confirming security change…")}</p> : null}{(message || status) ? <p role="status">{status ? accountStatusText(language, status) : message}</p> : null}
  </section>;
}
