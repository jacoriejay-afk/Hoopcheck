"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import RuntimeControlsEditor from "./RuntimeControlsEditor";
import { supabase } from "../../../lib/supabase";
import { announcementUpdate, validateAnnouncement, type Announcement } from "../../../lib/adminAnnouncement";

const fields = "enabled,title,body,revision";
async function ownerSession() {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error || !session) throw Error("Sign in as the owner.");
  const header = "Bearer " + session.access_token;
  const { data: { user }, error: userError } = await supabase.auth.getUser(session.access_token);
  const role = await supabase.rpc("get_current_user_admin_role").setHeader("Authorization", header);
  const owner = await supabase.rpc("is_approved_claim_owner").setHeader("Authorization", header);
  const mfa = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const after = await supabase.auth.getSession();
  if (userError || user?.id !== session.user.id || role.error || role.data !== "admin" || owner.error || owner.data !== true || mfa.error || mfa.data.currentLevel !== "aal2" || after.error || after.data.session?.user.id !== session.user.id) throw Error("Owner access and MFA verification required.");
  return { uid: session.user.id, header };
}
export default function AdminSettings() {
  const [value, setValue] = useState<Announcement | null>(null);
  const [status, setStatus] = useState("Checking owner access…");
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const epoch = useRef(0), lock = useRef(false), loadedUid = useRef<string | null>(null);
  useEffect(() => {
    const generation = ++epoch.current;
    loadedUid.current = null; setValue(null);
    const { data: { subscription } } = supabase.auth.onAuthStateChange(event => {
      if (["SIGNED_OUT", "SIGNED_IN", "USER_UPDATED", "MFA_CHALLENGE_VERIFIED"].includes(event)) {
        ++epoch.current; loadedUid.current = null; setValue(null); setStatus("Session changed. Reload settings.");
      }
    });
    void (async () => {
      try {
        const first = await ownerSession();
        const result = await supabase.from("hc_public_announcement").select(fields).eq("id", 1).single().setHeader("Authorization", first.header);
        const after = await ownerSession();
        if (generation !== epoch.current) return;
        if (result.error || !result.data || first.uid !== after.uid) throw Error();
        loadedUid.current = first.uid; setValue(result.data as Announcement); setStatus("Current settings loaded.");
      } catch { if (generation === epoch.current) setStatus("Settings unavailable. Verify owner MFA or retry after backend activation."); }
    })();
    return () => { ++epoch.current; loadedUid.current = null; subscription.unsubscribe(); };
  }, [reload]);
  async function save() {
    if (!value || lock.current || validateAnnouncement(value)) return;
    if (!window.confirm(value.enabled ? "Publish this announcement to user home screens?" : "Save this announcement as hidden?")) return;
    const generation = epoch.current;
    lock.current = true; setBusy(true); setStatus("Saving…");
    try {
      const first = await ownerSession();
      if (generation !== epoch.current || first.uid !== loadedUid.current) throw Error();
      const result = await supabase.from("hc_public_announcement").update(announcementUpdate(value)).eq("id", 1).eq("revision", value.revision).select(fields).single().setHeader("Authorization", first.header);
      const after = await ownerSession();
      if (generation !== epoch.current) return;
      if (result.error || !result.data || after.uid !== first.uid || result.data.revision !== value.revision + 1) throw Error();
      setValue(result.data as Announcement); setStatus("Saved and confirmed in the database.");
    } catch { if (generation === epoch.current) { setValue(null); setStatus("Save not confirmed. Reload to check current settings before retrying."); } }
    finally { lock.current = false; setBusy(false); }
  }
  return <main className="page-shell admin-light-shell"><div className="page-container"><header className="topbar"><Link href="/admin">Admin control center</Link></header><section className="hero-card"><h1>App announcements</h1><p className="muted">Owner-only controls. Requires verified MFA. Changes are audited; no billing or feature entitlements are modified.</p></section><section className="dashboard-card" style={{display:"grid",gap:12}}><p role="status">{status}</p><button className="btn" disabled={busy} onClick={()=>setReload(v=>v+1)}>Reload current settings</button>{value && <><label><input type="checkbox" checked={value.enabled} disabled={busy} onChange={e=>setValue({...value,enabled:e.target.checked})}/> Show announcement</label><label>Title<input maxLength={100} value={value.title} disabled={busy} onChange={e=>setValue({...value,title:e.target.value})}/></label><label>Message<textarea rows={4} maxLength={500} value={value.body} disabled={busy} onChange={e=>setValue({...value,body:e.target.value})}/></label><p className="muted">Revision {value.revision}. {validateAnnouncement(value)}</p><button className="btn" disabled={busy || !!validateAnnouncement(value)} onClick={()=>void save()}>Save announcement</button></>}</section><RuntimeControlsEditor /></div></main>;
}
