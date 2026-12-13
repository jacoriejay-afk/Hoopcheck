import { useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ProfilePhotoEditor } from "../../components/ProfilePhotoEditor";
import { Button, GlassCard } from "../../src/primitives";
import { supabase } from "../../src/lib/supabase";
import { useEntryTheme } from "../../src/theme";
import { useNativeAccount } from "../../src/native/useNativeAccount";
import { useNativeDraft } from "../../src/native/drafts";
import { useDevicePreferences } from "../../src/native/preferences";
import { heightPreview } from "../../src/native/heightPreview";
import { useActiveScreen } from "../../src/native/useActiveScreen";
import { parseProfileDraft, privateProfileRole, profileCovers, readOwnCover, readOwnProfile, saveOwnCover, saveOwnProfile, type EditableProfile, type OwnProfile, type ProfileCover } from "../../src/native/profileEditor";

export default function ProfileEditorScreen() {
  const theme = useEntryTheme(); const { account, loading: accountLoading, retry: retryAccount } = useNativeAccount(); const active = useActiveScreen();
  const { preferences, ready: preferencesReady, update: updatePreferences } = useDevicePreferences();
  const [unitsBusy, setUnitsBusy] = useState(false); const [unitsError, setUnitsError] = useState("");
  const measurementSystem = preferences.measurementSystem ?? "metric";
  const uid = account?.user.id; const [draft, setDraft] = useNativeDraft(`profile:edit:${uid}`, uid);
  const values = useMemo(() => { try { return parseProfileDraft(JSON.parse(draft)); } catch { return null; } }, [draft]);
  const [profile, setProfile] = useState<OwnProfile | null>(null); const [revision, setRevision] = useState(0);
  const [pending, setPending] = useState(false); const [message, setMessage] = useState(""); const [loading, setLoading] = useState(false);
  const [cover, setCover] = useState<{ owner: string; value: ProfileCover } | null>(null); const [coverError, setCoverError] = useState("");
  const actionScope = useRef(0);
  useEffect(() => { const scope = ++actionScope.current; setPending(false); setMessage(""); return () => { actionScope.current = scope + 1; }; }, [uid]);
  useEffect(() => {
    if (!uid || !active) return;
    let alive = true; setLoading(true); setMessage(""); setProfile(null);
    void readOwnProfile(supabase, uid).then(result => {
      if (!alive) return; setProfile(result);
      // Never overwrite edits entered while the verified profile read was pending.
      setDraft(current => {
        try { if (parseProfileDraft(JSON.parse(current))) return current; } catch { /* No valid draft yet. */ }
        return JSON.stringify(result);
      });
    }).catch(() => { if (alive) setMessage("Your profile could not be loaded. Try again."); }).finally(() => { if (alive) setLoading(false); });
    void readOwnCover(supabase, uid).then(value => { if (alive) { setCover({ owner: uid, value }); setCoverError(""); } }).catch(() => { if (alive) { setCover(null); setCoverError("Your profile cover could not be loaded. Try again."); } });
    return () => { alive = false; };
    // The functional draft setter reads the latest account-scoped value.
  }, [uid, active, revision, setDraft]);
  function change<K extends keyof EditableProfile>(key: K, value: EditableProfile[K]) { if (values) setDraft(JSON.stringify({ ...values, [key]: value })); }
  async function save(kind: "profile" | "cover") {
    if (!uid || pending || !values || profile?.id !== uid) return;
    const owner = uid; const scope = actionScope.current; setPending(true); setMessage("");
    try {
      if (kind === "cover") { if (cover?.owner !== owner) return; await saveOwnCover(supabase, owner, cover.value, process.env.EXPO_PUBLIC_SUPABASE_URL || "", process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY || ""); }
      else await saveOwnProfile(supabase, owner, values);
      if (scope === actionScope.current) setMessage(kind === "cover" ? "Profile cover saved." : "Profile saved.");
    } catch (error) { if (scope === actionScope.current) setMessage(error instanceof Error ? error.message : "Save could not be confirmed. Your draft is unchanged."); }
    finally { if (scope === actionScope.current) setPending(false); }
  }
  const field = (key: keyof typeof fieldNames, max: number, multiline = false) => <View key={key} style={{ gap: theme.spacing.sm }}><View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:theme.spacing.sm}}><Text style={{ ...theme.type.metadata,color: theme.foreground,fontWeight:"700",flexShrink:1 }}>{fieldNames[key]}</Text>{multiline?<Text style={{...theme.type.caption,color:theme.muted}}>{(values?.[key] || "").length}/{max}</Text>:null}</View><TextInput accessibilityLabel={fieldNames[key]} value={values?.[key] || ""} onChangeText={text => change(key, text)} maxLength={max} multiline={multiline} editable={!pending} style={{ ...theme.type.ui,...theme.type.body,minHeight: multiline ? 112 : theme.touch.prominent, padding: theme.spacing.md, borderWidth: 1, borderColor: theme.border, borderRadius: theme.radius.control, color: theme.foreground, backgroundColor: theme.input, textAlignVertical: multiline ? "top" : "center" }} /></View>;
  const toggle = (key: "free_agent" | "current_country_public", label: string) => <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}><Text style={{ color: theme.foreground, flex: 1 }}>{label}</Text><Switch accessibilityLabel={label} value={values?.[key] === true} disabled={pending} onValueChange={value => change(key, value)} trackColor={{ true: theme.accent }} /></View>;
  const canShow = uid && profile?.id === uid && values && !accountLoading && !loading;
  return <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} keyboardVerticalOffset={96} style={{ flex: 1 }}><SafeAreaView edges={["left", "right", "bottom"]} style={{ flex: 1, backgroundColor: theme.background }}><ScrollView keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: theme.spacing.lg, paddingBottom:theme.spacing.xxl,gap: theme.spacing.lg,maxWidth:680,width:"100%",alignSelf:"center" }}>
    <Text accessibilityRole="header" style={{ color: theme.foreground, ...theme.type.title }}>Edit your profile</Text>
    {!canShow ? <><Text accessibilityRole="progressbar" accessibilityState={{ busy: accountLoading || loading }} accessibilityLiveRegion="polite" style={{ color: theme.muted }}>{accountLoading || loading ? "Loading your profile…" : "Your profile is unavailable. Reconnect and verify your account."}</Text><Button secondary onPress={() => { if (!uid) retryAccount(); setRevision(value => value + 1); }}>Retry profile</Button></> : <>
      <GlassCard style={{gap:theme.spacing.md}}>
        <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Profile preview</Text>
        <View accessibilityLabel="Profile cover preview" style={{minHeight:120,borderRadius:theme.radius.hero,backgroundColor:cover?.owner === uid ? profileCovers.find(item => item.id === cover.value)?.color || theme.entityHero.background : theme.entityHero.background}}/>
        <Text testID="profile-draft-name-preview" style={{...theme.type.title,color:theme.foreground}}>{values.display_name.trim() || "Your display name"}</Text>
        {profile.username?<Text style={{...theme.type.metadata,color:theme.muted}}>@{profile.username}</Text>:null}
        {values.bio.trim()?<Text testID="profile-draft-bio-preview" style={{...theme.type.body,color:theme.foreground}}>{values.bio}</Text>:<Text style={{...theme.type.body,color:theme.muted}}>Your bio preview will appear here.</Text>}
        <Text style={{...theme.type.caption,color:theme.muted}}>Draft preview on this device. Changes are not published until saved.</Text>
      </GlassCard>
      <GlassCard style={{gap:theme.spacing.md}}>
        <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Profile photo & appearance</Text><ProfilePhotoEditor key={uid} userId={uid} enabled={!pending && !accountLoading} />
        {cover?.owner === uid ? <><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Profile cover</Text><Text style={{...theme.type.body,color:theme.muted}}>Choose a color for your private Account screen. This does not change your public player profile.</Text>
        <View accessibilityRole="radiogroup" accessibilityLabel="Profile cover color" style={{flexDirection:"row",flexWrap:"wrap",gap:theme.spacing.sm}}>{profileCovers.map(item => <Pressable key={item.id} accessibilityRole="radio" accessibilityLabel={`${item.label} cover`} accessibilityState={{checked:cover.value===item.id,disabled:pending}} disabled={pending} onPress={()=>setCover({owner:uid,value:item.id})} style={{flexGrow:1,flexBasis:92,minHeight:theme.touch.prominent,padding:theme.spacing.sm,borderWidth:2,borderColor:cover.value===item.id?theme.accent:theme.border,borderRadius:theme.radius.card,gap:theme.spacing.xs,backgroundColor:theme.surface}}><View accessible={false} style={{height:30,borderRadius:theme.radius.control,backgroundColor:item.color}}/><Text style={{...theme.type.caption,color:theme.foreground,fontWeight:cover.value===item.id?"700":"400"}}>{item.label}{cover.value===item.id?" · Selected":""}</Text></Pressable>)}</View><Button secondary disabled={pending} onPress={()=>void save("cover")}>Save profile cover</Button></>:null}
      </GlassCard>
      <View style={{gap:theme.spacing.xs,padding:theme.spacing.md,borderRadius:theme.radius.card,backgroundColor:theme.surface}}><Text style={{...theme.type.section,color:theme.foreground}}>Verified identity</Text><Text style={{...theme.type.body,color:theme.foreground}}>{[profile.first_name, profile.last_name].filter(Boolean).join(" ") || "Name managed by HoopCheck"}</Text><Text style={{...theme.type.metadata,color:theme.muted}}>{profile.username ? `@${profile.username} · ` : ""}{profile.account_type.replaceAll("_", " ")}</Text><Text style={{...theme.type.caption,color:theme.muted}}>Identity, role and verification details are managed through verification.</Text></View>
      {coverError ? <Text accessibilityRole="alert" style={{ color: theme.foreground }}>{coverError}</Text> : null}
      <View style={{gap:theme.spacing.md,padding:theme.spacing.md,borderRadius:theme.radius.card,backgroundColor:theme.surface,borderWidth:1,borderColor:theme.border}}><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>About you</Text>{field("display_name", 80)}{field("bio", 500, true)}{field("hometown", 120)}{field("nationality", 80)}</View>
      {profile.account_type === "player" ? <View style={{gap:theme.spacing.md,padding:theme.spacing.md,borderRadius:theme.radius.card,backgroundColor:theme.surface,borderWidth:1,borderColor:theme.border}}><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Basketball career</Text>{field("position", 30)}{field("height", 24)}<View style={{gap:8}}><Text style={{color:theme.muted}}>Height display units (this device)</Text><View accessibilityRole="radiogroup" style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{(["metric","imperial"] as const).map(unit=><Pressable key={unit} accessibilityRole="radio" accessibilityState={{checked:measurementSystem===unit,disabled:!preferencesReady||unitsBusy}} disabled={!preferencesReady||unitsBusy} onPress={()=>{setUnitsBusy(true);setUnitsError("");void updatePreferences({measurementSystem:unit}).catch(()=>setUnitsError("Couldn’t save measurement units. Try again.")).finally(()=>setUnitsBusy(false));}} style={{minHeight:48,padding:12,borderRadius:12,borderWidth:1,borderColor:measurementSystem===unit?theme.accent:theme.border}}><Text style={{color:theme.foreground}}>{unit==="metric"?"Metric (cm)":"Imperial (ft/in)"}</Text></Pressable>)}</View><Text style={{color:theme.muted}}>{heightPreview(values.height,measurementSystem) ? `Approximate height: ${heightPreview(values.height,measurementSystem)}` : "Enter an explicit unit (for example 193 cm or 6 ft 4 in) to preview a conversion."} Saved height is not changed by this preference.</Text>{unitsError?<Text accessibilityRole="alert" style={{color:theme.foreground}}>{unitsError}</Text>:null}</View><Text style={{ color: theme.muted }}>Professional years: {profile.years_pro || "Not set"}. Changes require verification.</Text>{field("current_country", 120)}{toggle("current_country_public", "Show current country publicly")}{toggle("free_agent", "Free agent")}{!values.free_agent ? field("current_team", 160) : null}<Text style={{ color: theme.muted }}>Current team is self-reported. Verified affiliations and review eligibility are handled separately.</Text></View> : null}
      <View style={{gap:theme.spacing.md,padding:theme.spacing.md,borderRadius:theme.radius.card,backgroundColor:theme.surface,borderWidth:1,borderColor:theme.border}}><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Basketball interests</Text>{field("favorite_teams", 500)}{field("favorite_leagues", 500)}{field("interests", 500, true)}</View>
      {profile.account_type === "coach" ? <View style={{gap:theme.spacing.md,padding:theme.spacing.md,borderRadius:theme.radius.card,backgroundColor:theme.surface,borderWidth:1,borderColor:theme.border}}><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Coaching career</Text>{field("experience_summary", 1000, true)}</View> : null}
      <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Privacy & visibility</Text>{privateProfileRole(profile.account_type) ? <Text style={{ color: theme.muted }}>Your account uses a private profile.</Text> : <View style={{ gap: 8 }}><Text style={{ color: theme.muted }}>Profile visibility</Text>{(["public", "players_only"] as const).map(value => <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: values.profile_visibility === value }} disabled={pending} onPress={() => change("profile_visibility", value)} style={{ minHeight: 48, justifyContent: "center", padding: 12, borderWidth: 1, borderColor: values.profile_visibility === value ? theme.accent : theme.border, borderRadius: 12 }}><Text style={{ color: theme.foreground }}>{value === "public" ? "Public profile" : "Players only"}</Text></Pressable>)}</View>}
      <View style={{gap:theme.spacing.sm,padding:theme.spacing.md,borderRadius:theme.radius.card,backgroundColor:theme.surface}}><Text style={{...theme.type.section,color:theme.foreground}}>Save your changes</Text><Button disabled={pending} onPress={() => void save("profile")}>{pending ? "Saving…" : "Save profile"}</Button>
      <Button secondary disabled={pending} onPress={() => { setDraft(""); setRevision(value => value + 1); }}>Discard draft and reload</Button>
      <Text style={{...theme.type.caption,color:theme.muted}}>Unsent profile edits stay on this device during this session and clear when you sign out.</Text></View>
    </>}
    {message && uid ? <Text accessibilityRole="alert" style={{ color: theme.foreground }}>{message}</Text> : null}
  </ScrollView></SafeAreaView></KeyboardAvoidingView>;
}
const fieldNames = { display_name: "Display name", bio: "Bio", hometown: "Hometown", nationality: "Nationality", favorite_teams: "Favorite teams", favorite_leagues: "Favorite leagues", interests: "Interests and specialties", experience_summary: "Coaching experience", position: "Position", height: "Height", current_country: "Current country", current_team: "Current team" } as const;
