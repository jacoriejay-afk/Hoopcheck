import { useEffect, useRef, useState } from "react";
import { Alert, Pressable, Switch, Text, View } from "react-native";
import { supabase } from "../src/lib/supabase";
import { readWithDeadline } from "../src/native/readDeadline";
import { useEntryTheme } from "../src/theme";
import { RUNTIME_FIELDS as fields, parseRuntimeControls, runtimeUpdate, type RuntimeControls } from "../../../lib/adminRuntimeControls";
async function ownerSession(uid: string) {
  const first = await readWithDeadline(() => supabase.auth.getSession());
  if (first.error || first.data.session?.user.id !== uid) throw Error("Session changed");
  const token = first.data.session.access_token, header = "Bearer " + token;
  const actual = await readWithDeadline(() => supabase.auth.getUser(token));
  const role = await readWithDeadline(() => supabase.rpc("get_current_user_admin_role").setHeader("Authorization", header));
  const owner = await readWithDeadline(() => supabase.rpc("is_approved_claim_owner").setHeader("Authorization", header));
  const mfa = await readWithDeadline(() => supabase.auth.mfa.getAuthenticatorAssuranceLevel());
  const last = await readWithDeadline(() => supabase.auth.getSession());
  if (actual.error || actual.data.user?.id !== uid || !actual.data.user.email_confirmed_at || role.error || role.data !== "admin" || owner.error || owner.data !== true || mfa.error || mfa.data.currentLevel !== "aal2" || last.error || last.data.session?.user.id !== uid) throw Error("Owner MFA required");
  return header;
}
export function OwnerRuntimeControlsEditor({uid}:{uid:string}) {
  const t = useEntryTheme();
  const [value,setValue] = useState<RuntimeControls|null>(null), [allowed,setAllowed] = useState(false), [status,setStatus] = useState(""), [busy,setBusy] = useState(false), [reload,setReload] = useState(0);
  const epoch = useRef(0), lock = useRef(false);
  useEffect(() => {
    const generation = ++epoch.current;
    setAllowed(false); setValue(null); setStatus(""); setBusy(false);
    const {data:{subscription}} = supabase.auth.onAuthStateChange(event => {
      if (["SIGNED_OUT","SIGNED_IN","USER_UPDATED","MFA_CHALLENGE_VERIFIED"].includes(event)) { ++epoch.current; setAllowed(false); setValue(null); setBusy(false); }
    });
    void (async () => {
      try {
        const header = await ownerSession(uid);
        if (generation !== epoch.current) return;
        setAllowed(true);
        const result = await readWithDeadline(() => supabase.from("hc_runtime_controls").select(fields).eq("id",1).single().setHeader("Authorization",header));
        await ownerSession(uid);
        if (generation !== epoch.current) return;
        if (result.error || !result.data) throw Error();
        const parsed = parseRuntimeControls(result.data); if (!parsed) throw Error(); setValue(parsed);
      } catch { if (generation === epoch.current) setStatus("Settings unavailable. Verify owner MFA and backend activation."); }
    })();
    return () => { ++epoch.current; subscription.unsubscribe(); };
  }, [uid,reload]);
  async function save(snapshot:RuntimeControls, generation:number) {
    if (lock.current || generation !== epoch.current) return;
    lock.current = true; setBusy(true); setStatus("Saving…");
    try {
      const header = await ownerSession(uid);
      if (generation !== epoch.current) return;
      const result = await readWithDeadline(() => supabase.from("hc_runtime_controls").update(runtimeUpdate(snapshot)).eq("id",1).eq("revision",snapshot.revision).select(fields).single().setHeader("Authorization",header));
      await ownerSession(uid);
      if (generation !== epoch.current) return;
      if (result.error || result.data?.revision !== snapshot.revision+1) throw Error();
      const parsed = parseRuntimeControls(result.data); if (!parsed) throw Error(); setValue(parsed); setStatus("Saved and confirmed.");
    } catch { if (generation === epoch.current) {setValue(null);setStatus("Save not confirmed. Reload before retrying.");} }
    finally { lock.current = false; if (generation === epoch.current) setBusy(false); }
  }
  if (!allowed) return null;
  return <View style={{gap:10,paddingVertical:12}}><Text accessibilityRole="header" style={{color:t.foreground,fontWeight:"700",fontSize:18}}>Feature maintenance</Text>
    <Text style={{color:t.muted}}>Pause new HoopFeed publications, including shares and stories, or new FanFeed publications separately. Existing posts, moderation, account access and billing remain available.</Text>
    {value ? <><View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}><Text style={{color:t.foreground,flex:1}}>Pause new HoopFeed publications</Text><Switch accessibilityLabel="Pause new HoopFeed publications" value={value.feed_publication_paused} disabled={busy} onValueChange={feed_publication_paused=>setValue({...value,feed_publication_paused})}/></View>
    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:8}}><Text style={{color:t.foreground,flex:1}}>Pause new FanFeed publications</Text><Switch accessibilityLabel="Pause new FanFeed publications" value={value.fan_feed_publication_paused} disabled={busy} onValueChange={fan_feed_publication_paused=>setValue({...value,fan_feed_publication_paused})}/></View>
    <Text style={{color:t.muted}}>Revision {value.revision}</Text>
    <Pressable accessibilityRole="button" disabled={busy} onPress={()=>{const snapshot=value,generation=epoch.current; Alert.alert("Confirm feature setting",`HoopFeed: ${snapshot.feed_publication_paused?"paused":"open"}; FanFeed: ${snapshot.fan_feed_publication_paused?"paused":"open"}.`,[{text:"Cancel",style:"cancel"},{text:"Save",onPress:()=>void save(snapshot,generation)}]);}} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.accent,fontWeight:"700"}}>Confirm feature setting</Text></Pressable></>:null}
    {status?<Text accessibilityRole="alert" style={{color:t.foreground}}>{status}</Text>:null}
    <Pressable accessibilityRole="button" disabled={busy} onPress={()=>setReload(v=>v+1)} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:t.accent}}>Reload feature settings</Text></Pressable></View>;
}
