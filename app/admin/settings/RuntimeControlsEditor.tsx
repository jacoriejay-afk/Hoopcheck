"use client";
import { useEffect, useRef, useState } from "react";
import { supabase } from "../../../lib/supabase";
import { RUNTIME_FIELDS as fields, parseRuntimeControls, runtimeUpdate, type RuntimeControls } from "../../../lib/adminRuntimeControls";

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
export default function RuntimeControlsEditor() {
  const [value, setValue] = useState<RuntimeControls | null>(null);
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
        const result = await supabase.from("hc_runtime_controls").select(fields).eq("id", 1).single().setHeader("Authorization", first.header);
        const after = await ownerSession();
        if (generation !== epoch.current) return;
        if (result.error || !result.data || first.uid !== after.uid) throw Error();
        loadedUid.current = first.uid; const parsed = parseRuntimeControls(result.data); if (!parsed) throw Error(); setValue(parsed); setStatus("Current settings loaded.");
      } catch { if (generation === epoch.current) setStatus("Settings unavailable. Verify owner MFA or retry after backend activation."); }
    })();
    return () => { ++epoch.current; loadedUid.current = null; subscription.unsubscribe(); };
  }, [reload]);
  async function save() {
    if (!value || lock.current) return;
    if (!window.confirm(`Save publication settings? HoopFeed: ${value.feed_publication_paused ? "paused" : "open"}; FanFeed: ${value.fan_feed_publication_paused ? "paused" : "open"}.`)) return;
    const generation = epoch.current;
    lock.current = true; setBusy(true); setStatus("Saving…");
    try {
      const first = await ownerSession();
      if (generation !== epoch.current || first.uid !== loadedUid.current) throw Error();
      const result = await supabase.from("hc_runtime_controls").update(runtimeUpdate(value)).eq("id", 1).eq("revision", value.revision).select(fields).single().setHeader("Authorization", first.header);
      const after = await ownerSession();
      if (generation !== epoch.current) return;
      if (result.error || !result.data || after.uid !== first.uid || result.data.revision !== value.revision + 1) throw Error();
      const parsed = parseRuntimeControls(result.data); if (!parsed) throw Error(); setValue(parsed); setStatus("Saved and confirmed in the database.");
    } catch { if (generation === epoch.current) { setValue(null); setStatus("Save not confirmed. Reload to check current settings before retrying."); } }
    finally { lock.current = false; setBusy(false); }
  }
  return <section className="dashboard-card" style={{display:"grid",gap:12,marginTop:18}}><h2>Feature maintenance</h2><p className="muted">Pause new HoopFeed publications, including shares and stories, or pause new FanFeed publications separately. Existing posts, moderation, account access and billing are unaffected. This does not pause all of HoopCheck.</p><p role="status">{status}</p><button className="btn" disabled={busy} onClick={()=>setReload(v=>v+1)}>Reload current feature settings</button>{value && <><label><input type="checkbox" checked={value.feed_publication_paused} disabled={busy} onChange={e=>setValue({...value,feed_publication_paused:e.target.checked})}/> Pause new HoopFeed publications</label><label><input type="checkbox" checked={value.fan_feed_publication_paused} disabled={busy} onChange={e=>setValue({...value,fan_feed_publication_paused:e.target.checked})}/> Pause new FanFeed publications</label><p className="muted">Revision {value.revision}</p><button className="btn" disabled={busy} onClick={()=>void save()}>Confirm feature setting</button></>}</section>;
}
