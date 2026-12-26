import { nativeRawCapabilityAllowed, guardNativeRawHttp } from "../../src/native/reviewRawEffects";
import {useForegroundHomeResetProtection} from "../../src/native/useForegroundHomeResetProtection";
import { useNetwork } from "../../src/native/network";
import { ProfileOptionPicker } from "../../components/ProfileOptionPicker";
import { countryChoices, countryFlag } from "../../src/countryFlag";
import { CurrentTeamPicker } from "../../components/CurrentTeamPicker";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { usePreventRemove } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import { useNativeLanguage } from "../../src/native/NativeLanguageProvider";
import { nativeDirection } from "../../src/native/languageCopy";
import { useEditorialType } from "../../src/editorialType";
import { ProfileAvatar } from "../../components/ProfileAvatar";
import { NativePageHeader } from "../../components/NativePageHeader";
import { HoopCheckLoading } from "../../components/HoopCheckLoading";
import { saveProfileEditParts, type EditPart } from "../../src/native/profileEditSave";
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import { SafeAreaView } from "react-native-safe-area-context";
import { PrivateCoverPhoto } from "../../components/PrivateCoverPhoto";
import { ProfilePhotoEditor } from "../../components/ProfilePhotoEditor";
import { Button } from "../../src/primitives";
import { supabase } from "../../src/lib/supabase";
import { useEntryTheme } from "../../src/theme";
import { useNativeAccount } from "../../src/native/useNativeAccount";
import { useNativeDraft } from "../../src/native/drafts";
import { useDevicePreferences } from "../../src/native/preferences";
import { heightPreview } from "../../src/native/heightPreview";
import { useActiveScreen } from "../../src/native/useActiveScreen";
import { createProfileVisibilityIntent, resolveProfileEditDraft, parseProfileDraft, privateProfileRole, profileCovers, profileLayouts, profileSocialFields, readOwnAppearance, readOwnProfile, saveOwnAppearance, saveOwnProfile, type EditableProfile, type OwnProfile, type ProfileAppearance, type ProfileVisibilityIntent } from "../../src/native/profileEditor";

const countryOptions = countryChoices.map(country => ({ value: country.name, label: country.name }));
const positionOptions = [
  { value: "PG", label: "Point guard (PG)" }, { value: "SG", label: "Shooting guard (SG)" },
  { value: "SF", label: "Small forward (SF)" }, { value: "PF", label: "Power forward (PF)" },
  { value: "C", label: "Center (C)" },
];

export default function ProfileEditorScreen() {
  const {section:requestedSection}=useLocalSearchParams<{section?:string}>();
  const {language}=useNativeLanguage();
  const direction=nativeDirection(language);
  const {offline}=useNetwork();
  const theme = useEntryTheme(); const type=useEditorialType(); const router = useRouter(); const navigation = useNavigation();
  const { account, loading: accountLoading, error: accountError, retry: retryAccount } = useNativeAccount(); const active = useActiveScreen();
  const { preferences, ready: preferencesReady, update: updatePreferences } = useDevicePreferences();
  const [unitsBusy, setUnitsBusy] = useState(false); const [unitsError, setUnitsError] = useState("");
  const measurementSystem = preferences.measurementSystem ?? "metric";
  const uid = account?.user.id; const [draft, setDraft] = useNativeDraft(`profile:edit:${uid}`, uid);
  const [profile, setProfile] = useState<OwnProfile | null>(null); const [revision, setRevision] = useState(0);
  // Visibility is a deliberate, in-memory owner choice, never an inferred or
  // replayed text-draft field from a prior app session.
  const [visibilityIntent, setVisibilityIntent] = useState<ProfileVisibilityIntent | null>(null);
  const values = useMemo(() => {
    if (!uid || profile?.id !== uid) return null;
    try { return resolveProfileEditDraft(draft ? JSON.parse(draft) : null, profile, visibilityIntent); }
    catch { return resolveProfileEditDraft(null, profile, visibilityIntent); }
  }, [draft, profile, uid, visibilityIntent]);
  const [pending, setPending] = useState(false); const [message, setMessage] = useState(""); const [loading, setLoading] = useState(true);
  const [appearance, setAppearance] = useState<{ owner: string; value: ProfileAppearance } | null>(null);
  const [appearanceDraft, setAppearanceDraft] = useNativeDraft(`profile:appearance:${uid}`, uid);
  const [coverError, setCoverError] = useState("");
  const [appearanceLoading, setAppearanceLoading] = useState(true);
  const [failed, setFailed] = useState<EditPart[]>([]);
  const [section, setSection] = useState<"photo" | "cover" | null>(null);
  const [approvedPhoto, setApprovedPhoto] = useState<{owner:string;uri:string|null}|null>(null);
  const [photoDraft, setPhotoDraft] = useState(false);
  const [coverDraft, setCoverDraft] = useState(false);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [coverBusy, setCoverBusy] = useState(false);
 useForegroundHomeResetProtection(Boolean(photoDraft||coverDraft||avatarBusy||coverBusy||unitsBusy));
  const [coverRevision,setCoverRevision]=useState(0);
  const mediaBusy = avatarBusy || coverBusy;
  const [leaving, setLeaving] = useState<null | (() => void)>(null);
  const saving = useRef(false);
  const actionScope = useRef(0);
  useEffect(() => { const scope = ++actionScope.current; setVisibilityIntent(null); setPending(false); setMessage(""); setAppearance(null); setCoverError(""); setFailed([]); setLeaving(null); setSection(requestedSection==="cover"?"cover":null); setApprovedPhoto(null); setPhotoDraft(false); setCoverDraft(false); setAvatarBusy(false); setCoverBusy(false); saving.current=false; return () => { actionScope.current = scope + 1; }; }, [uid,requestedSection]);
  useEffect(() => {
    const { data } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" || event === "SIGNED_IN") setVisibilityIntent(null);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!uid || !active) return;
    let alive = true; setAppearanceLoading(true);
    void readOwnProfile(supabase, uid).then(result => {
      if (!alive) return; setProfile(result);
    }).catch(() => { if (alive) {setProfile(previous=>previous?.id===uid?previous:null);setMessage("Profile refresh failed. Your draft is retained.");} }).finally(() => { if (alive) setLoading(false); });
    void readOwnAppearance(supabase,uid).then(value => {
      if (alive) { setAppearance({ owner: uid, value }); setCoverError(""); }
    }).catch(() => {
      if (alive) { setAppearance(previous=>previous?.owner===uid?previous:null); setCoverError("Profile style could not be refreshed."); }
    }).finally(() => { if (alive) setAppearanceLoading(false); });
    const avatarRead = new AbortController();
    const avatarTimeout = setTimeout(() => avatarRead.abort(), 8000);
    void (async () => {
      try {
        const session = await supabase.auth.getSession();
        const token = session.data.session?.access_token;
        if (!alive || avatarRead.signal.aborted || session.error || session.data.session?.user.id !== uid || !token) return;
        const { data } = await supabase.from("profiles").select("avatar_url,avatar_moderation_status")
          .eq("id", uid).setHeader("Authorization", `Bearer ${token}`).abortSignal(avatarRead.signal).maybeSingle();
        if (alive && !avatarRead.signal.aborted) setApprovedPhoto({owner:uid,uri:data?.avatar_moderation_status==="approved"?data.avatar_url:null});
      } catch { /* The initials fallback does not block profile editing. */ }
      finally { clearTimeout(avatarTimeout);if(alive)setApprovedPhoto(previous=>previous?.owner===uid?previous:{owner:uid,uri:null}); }
    })();
    return () => { alive = false; clearTimeout(avatarTimeout); avatarRead.abort(); };
  }, [uid, active, revision]);
  const change = useCallback(<K extends keyof EditableProfile,>(key: K, value: EditableProfile[K]) => {
    if (values && profile && uid && profile.id === uid && !saving.current) {
      if (key === "profile_visibility") setVisibilityIntent(createProfileVisibilityIntent(profile, value as EditableProfile["profile_visibility"]));
      setDraft(JSON.stringify({ ...values, [key]: value })); setMessage("");
    }
  }, [values, profile, uid]);
  const savedAppearance = appearance?.owner === uid ? appearance?.value : null;
  const ownAppearance = useMemo(() => {
    if (!savedAppearance || !appearanceDraft) return savedAppearance;
    try {
      const candidate = JSON.parse(appearanceDraft) as ProfileAppearance;
      if (profileCovers.some(cover => cover.id === candidate.cover) && profileLayouts.includes(candidate.layout) &&
          profileSocialFields.every(field => typeof candidate.links?.[field.key] === "string" && candidate.links[field.key].length <= 250)) return candidate;
    } catch { /* Ignore malformed session drafts. */ }
    return savedAppearance;
  }, [appearanceDraft,savedAppearance]);
  const detailsDirty = Boolean(values && profile?.id === uid && JSON.stringify(values) !== JSON.stringify(parseProfileDraft(profile)));
  const appearanceDirty = Boolean(ownAppearance && savedAppearance && JSON.stringify(ownAppearance) !== JSON.stringify(savedAppearance));
  function changeAppearance(value:ProfileAppearance){if(!uid||saving.current)return;setAppearanceDraft(JSON.stringify(value));setMessage("");}
  const hasDraft = detailsDirty || appearanceDirty || Boolean(!savedAppearance && appearanceDraft) || photoDraft || coverDraft;
  usePreventRemove(Boolean(uid && (hasDraft || pending || mediaBusy)), ({data}) => {
    Keyboard.dismiss();
    if (pending || mediaBusy) { setMessage("Wait for the current change to finish."); return; }
    setLeaving(() => () => navigation.dispatch(data.action));
  });
  function goBack() { if (router.canGoBack()) router.back(); else router.replace("/account"); }
  async function save() {
    if (!nativeRawCapabilityAllowed("first-party-api")||!uid || saving.current || mediaBusy || !values || profile?.id !== uid || (!detailsDirty && !appearanceDirty)) return;
    const owner = uid, scope = actionScope.current;
    const current = () => scope === actionScope.current;
    saving.current = true; setPending(true); setMessage(""); setFailed([]);
    Keyboard.dismiss();
    const writes: Parameters<typeof saveProfileEditParts>[0] = [];
    if (detailsDirty) writes.push({part:"details",write:async()=>{
      const selectedVisibility = values.profile_visibility !== profile.profile_visibility ? visibilityIntent : null;
      const saved = await saveOwnProfile(supabase, owner, values, selectedVisibility);
      if (current()) {
        setProfile(previous => previous?.id === owner ? saved : previous);
        setVisibilityIntent(null); setDraft("");
      }
    }});
    if (appearanceDirty && ownAppearance) writes.push({part:"appearance",write:async()=>{
      const result = await guardNativeRawHttp(()=>saveOwnAppearance(supabase,owner,ownAppearance,process.env.EXPO_PUBLIC_SUPABASE_URL||"",process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY||""));
      if (current()) { setAppearance({owner,value:result}); setAppearanceDraft(""); }
    }});
    try {
      const result = await saveProfileEditParts(writes,current);
      if (!current()) return;
      setFailed(result.failed.map(item => item.part));
      if (!result.failed.length) setMessage("Changes saved.");
      else {
        if (result.failed.some(item => item.part === "appearance")) setSection("cover");
        const saved = result.saved.map(part => part === "details" ? "Profile details" : "Member appearance");
        setMessage([saved.length ? saved.join(" and ") + " saved." : "", ...result.failed.map(item => (item.part === "details" ? "Profile details: " : "Member appearance: ") + item.message)].filter(Boolean).join(" "));
      }
    } finally { if (current()) { saving.current=false; setPending(false); } }
  }
  const discard = () => {
    setVisibilityIntent(null); setDraft(""); setAppearanceDraft(""); setMessage(""); setFailed([]); setSection(null); setRevision(value=>value+1);
  };
  const fold = (title:string, children:ReactNode, detail?:string) => <EditSection title={title} detail={detail}>{children}</EditSection>;
  const field = (key: keyof typeof fieldNames, max: number, multiline = false) => <View key={key} style={{ gap: theme.spacing.sm }}><View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center",gap:theme.spacing.sm}}><Text style={{ ...theme.type.metadata,color: theme.foreground,fontWeight:"700",flexShrink:1 }}>{fieldNames[key]}</Text>{multiline?<Text style={{...theme.type.caption,color:theme.muted}}>{(values?.[key] || "").length}/{max}</Text>:null}</View><TextInput keyboardAppearance={theme.dark?"dark":"light"} accessibilityLabel={fieldNames[key]} value={values?.[key] || ""} onChangeText={text => change(key, text)} maxLength={max} multiline={multiline} editable={!pending} style={{ ...theme.type.ui,...theme.type.body,minHeight: multiline ? 112 : theme.touch.prominent, padding: theme.spacing.md, borderWidth: 1, borderColor: theme.border, borderRadius: theme.radius.control, color: theme.foreground, backgroundColor: theme.input, textAlign:direction==="rtl"?"right":"left",textAlignVertical: multiline ? "top" : "center" }} /></View>;
  const toggle = (key: "free_agent" | "current_country_public", label: string) => <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}><Text style={{ color: theme.foreground, flex: 1 }}>{label}</Text><Switch accessibilityLabel={label} value={values?.[key] === true} disabled={pending} onValueChange={value => change(key, value)} trackColor={{ false: theme.border, true: theme.accent }} /></View>;
  const careerEntry=requestedSection==="career"&&profile?.account_type==="player";
  function chooseCurrentTeam(name: string) {
    if (!values || saving.current) return;
    setDraft(JSON.stringify({ ...values, current_team: name, free_agent: name ? false : values.free_agent }));
    if (!name) { setMessage("Team cleared. Tap Save to update your Career Passport."); return; }
    setMessage(values.current_team===name&&!values.free_agent ? "Current team is already selected." : "Team selected. Tap Save to update your Career Passport.");
  }
  const currentTeamControls=<>
    <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12}}>
      <Text style={{color:theme.foreground,flex:1}}>Free agent</Text>
      <Switch accessibilityLabel="Free agent" value={values?.free_agent===true} disabled={pending} onValueChange={value=>change("free_agent",value)} trackColor={{false:theme.border,true:theme.accent}}/>
    </View>
    {!values?.free_agent?<View style={{gap:theme.spacing.sm}}>
      <Text style={{...theme.type.metadata,color:theme.foreground,fontWeight:"700"}}>{fieldNames.current_team}</Text>
      <TextInput keyboardAppearance={theme.dark?"dark":"light"} accessibilityLabel={fieldNames.current_team} value={values?.current_team||""} onChangeText={value=>change("current_team",value)} maxLength={160} editable={!pending} style={{...theme.type.ui,...theme.type.body,minHeight:theme.touch.prominent,padding:theme.spacing.md,borderWidth:1,borderColor:theme.border,borderRadius:theme.radius.control,color:theme.foreground,backgroundColor:theme.input,textAlign:direction==="rtl"?"right":"left"}}/>
    </View>:null}
    <CurrentTeamPicker key={uid} disabled={pending} offline={offline} currentTeam={values?.current_team??""} onSelect={chooseCurrentTeam}/>
    <Text style={{color:theme.muted}}>Current team is self-reported. Save your profile to show it on your Passport. It does not verify a club or unlock reviews.</Text>
  </>;
  const canShow = Boolean(uid && profile?.id === uid && values && !accountLoading);
  const isLoading = !canShow && (accountLoading || Boolean(uid && loading));
  const cover = profileCovers.find(item=>item.id===ownAppearance?.cover)?.color || theme.entityHero.background;
  const coverHeight = ownAppearance?.layout === "compact" ? 96 : ownAppearance?.layout === "showcase" ? 148 : 120;
  const avatarUri = approvedPhoto?.owner === uid ? approvedPhoto?.uri : null;
  return <View style={{flex:1,backgroundColor:theme.background}}>
    <NativePageHeader title="Edit profile" onBack={goBack} trailing={
      <Pressable accessibilityRole="button" accessibilityLabel="Save changes" accessibilityState={{disabled:!canShow||pending||mediaBusy||(!detailsDirty&&!appearanceDirty),busy:pending}}
        disabled={!canShow||pending||mediaBusy||(!detailsDirty&&!appearanceDirty)} onPress={()=>void save()}
        style={{minHeight:44,minWidth:58,justifyContent:"center",alignItems:"center"}}>
        <Text style={{color: canShow&&(detailsDirty||appearanceDirty)&&!pending&&!mediaBusy?theme.chrome.ink:theme.chrome.quiet,fontWeight:"800"}}>{pending?"Saving…":"Save"}</Text>
      </Pressable>}/>
    <KeyboardAvoidingView behavior={Platform.OS==="ios"?"padding":undefined} style={{flex:1}}>
      <SafeAreaView edges={["left","right","bottom"]} style={{flex:1}}>
        {leaving ? <View accessibilityViewIsModal style={{direction,padding:theme.spacing.lg,gap:theme.spacing.sm}}>
          <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Leave without saving?</Text>
          <Text style={{color:theme.muted}}>Profile details and style stay in your draft until you sign out. Unsent photo selections will be lost.</Text>
          <Button onPress={()=>setLeaving(null)}>Keep editing</Button>
          <Button secondary onPress={()=>{const leave=leaving;setLeaving(null);leave();}}>Leave & keep draft</Button>
        </View> : null}
        {message && canShow ? <View style={{paddingHorizontal:theme.spacing.lg,paddingVertical:theme.spacing.sm}}><Text accessibilityRole={failed.length?"alert":undefined} accessibilityLiveRegion="polite" style={{color:theme.foreground}}>{message}</Text></View> : null}
        <ScrollView accessibilityElementsHidden={Boolean(leaving)} importantForAccessibility={leaving?"no-hide-descendants":"auto"} scrollEnabled={!leaving} pointerEvents={leaving?"none":"auto"} keyboardDismissMode="on-drag" keyboardShouldPersistTaps="handled" contentContainerStyle={{direction,padding:theme.spacing.md,paddingBottom:theme.spacing.xl,gap:theme.spacing.md,maxWidth:640,width:"100%",alignSelf:"center"}}>
          {canShow&&!careerEntry?<Button secondary disabled={pending||mediaBusy||Boolean(leaving)} onPress={()=>router.push("/account/creator-showcase")}>Edit creator showcase</Button>:null}
          {canShow&&careerEntry?<View style={{gap:10}}><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Current team</Text>{currentTeamControls}</View>:null}
        {isLoading ? <HoopCheckLoading compact label="Loading your profile…" /> : !canShow || !uid || !profile || !values ? <>
          <Text accessibilityRole="alert" style={{color:theme.muted}}>{message || accountError || "Your profile could not be loaded."}</Text>
          <Button secondary onPress={()=>{if(!uid)retryAccount();else setLoading(true);setRevision(value=>value+1);}}>Retry profile</Button>
        </> : <>
          <View style={{gap:theme.spacing.xs}}>
            <Pressable accessibilityRole="button" accessibilityLabel="Edit member cover and style" accessibilityState={{expanded:section==="cover"}} onPress={()=>setSection(section==="cover"?null:"cover")} style={{height:coverHeight,borderRadius:theme.radius.card,backgroundColor:theme.entityHero.background,overflow:"hidden"}}>
              <LinearGradient accessible={false} pointerEvents="none" colors={["#201611",cover,"#2B1B13"]} start={{x:0,y:.7}} end={{x:1,y:0}} style={StyleSheet.absoluteFill}/>
              <PrivateCoverPhoto key={uid+":"+coverRevision} owner={uid} />
              <View pointerEvents="none" style={{position:"absolute",top:10,end:10,backgroundColor:"#181818",paddingHorizontal:10,paddingVertical:7,borderRadius:20}}><Text style={{color:"#FFFFFF",fontWeight:"700"}}>Edit cover</Text></View>
            </Pressable>
            <View style={{marginHorizontal:12,flexDirection:"row",gap:12,alignItems:"flex-start"}}>
              <Pressable accessibilityRole="button" accessibilityLabel="Edit profile photo" accessibilityState={{expanded:section==="photo"}} onPress={()=>setSection(section==="photo"?null:"photo")} style={{marginTop:-30,width:64,height:64,borderRadius:32,borderWidth:3,borderColor:theme.background,backgroundColor:theme.surface,alignItems:"center",justifyContent:"center"}}>
                <ProfileAvatar name={values.display_name.trim()||"HoopCheck member"} size={58} url={avatarUri} identityPending={approvedPhoto?.owner!==uid} deferFallback/>
                <View pointerEvents="none" style={{position:"absolute",right:-4,bottom:-2,padding:4,borderRadius:12,backgroundColor:theme.surface}}><Ionicons name="camera-outline" size={15} color={theme.accentText}/></View>
              </Pressable>
              <View style={{flex:1,minWidth:0,paddingTop:2}}><Text testID="profile-draft-name-preview" style={{...theme.type.section,color:theme.foreground}}>{values.display_name.trim()||"Your display name"}{values.nationality&&countryFlag(values.nationality)?` ${countryFlag(values.nationality)}`:""}</Text>{profile.username?<Text style={{color:theme.muted}}>@{profile.username}</Text>:null}</View>
            </View>
          </View>
          <View style={{display:section==="photo"?"flex":"none"}}><ProfilePhotoEditor key={uid+":"+revision} userId={uid} enabled={!pending&&!coverBusy} onDraft={setPhotoDraft} onBusy={setAvatarBusy} onApproved={(uri)=>setApprovedPhoto({owner:uid,uri})} /></View>
          <View style={{display:section==="cover"?"flex":"none",gap:theme.spacing.md}}>
            <Text style={{color:theme.muted}}>Member appearance only. This doesn’t change your public player profile.</Text>
            <PrivateCoverPhoto key={"cover:"+uid+":"+revision} owner={uid} edit visible={section==="cover"} disabled={pending||avatarBusy} onDraft={setCoverDraft} onBusy={setCoverBusy} onSaved={()=>setCoverRevision(v=>v+1)} />
            {appearanceLoading?<HoopCheckLoading compact label="Loading member appearance…" />:ownAppearance?<>
              <Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Cover color</Text>
              <View accessibilityRole="radiogroup" accessibilityLabel="Profile cover color" style={{flexDirection:"row",flexWrap:"wrap",gap:theme.spacing.sm}}>{profileCovers.map(item => <Pressable key={item.id} accessibilityRole="radio" accessibilityLabel={`${item.label} cover`} accessibilityState={{checked:ownAppearance.cover===item.id,disabled:pending}} disabled={pending} onPress={()=>changeAppearance({...ownAppearance,cover:item.id})} style={{flexGrow:1,flexBasis:92,minHeight:theme.touch.prominent,padding:theme.spacing.sm,borderWidth:2,borderColor:ownAppearance.cover===item.id?theme.accent:theme.border,borderRadius:theme.radius.card,gap:theme.spacing.xs,backgroundColor:theme.surface}}><View accessible={false} style={{height:30,borderRadius:theme.radius.control,backgroundColor:item.color}}/><Text style={{...theme.type.caption,color:theme.foreground,fontWeight:ownAppearance.cover===item.id?"700":"400"}}>{item.label}{ownAppearance.cover===item.id?" · Selected":""}</Text></Pressable>)}</View><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Profile layout</Text><View accessibilityRole="radiogroup" accessibilityLabel="Profile layout" style={{gap:8}}>{profileLayouts.map(layout=><Pressable key={layout} accessibilityRole="radio" accessibilityState={{checked:ownAppearance.layout===layout,disabled:pending}} disabled={pending} onPress={()=>changeAppearance({...ownAppearance,layout})} style={{minHeight:48,padding:12,borderRadius:theme.radius.control,borderWidth:1,borderColor:ownAppearance.layout===layout?theme.accent:theme.border,backgroundColor:ownAppearance.layout===layout?theme.accentSurface:theme.surface}}><Text style={{color:theme.foreground,fontWeight:"700"}}>{layout==="compact"?"Compact · more on screen":layout==="showcase"?"Showcase · bold player identity":"Standard · balanced"}{ownAppearance.layout===layout?" ✓":""}</Text></Pressable>)}</View><Text accessibilityRole="header" style={{...theme.type.section,color:theme.foreground}}>Social links</Text>{profileSocialFields.map(field=><View key={field.key} style={{gap:5}}><Text style={{color:theme.foreground,fontWeight:"700"}}>{field.label}</Text><TextInput accessibilityLabel={field.label+" URL"} keyboardType="url" autoCapitalize="none" autoCorrect={false} maxLength={250} editable={!pending} value={ownAppearance.links[field.key]} onChangeText={value=>changeAppearance({...ownAppearance,links:{...ownAppearance.links,[field.key]:value}})} placeholder={field.host?"https://"+field.host+"/yourprofile":"https://yourwebsite.com"} placeholderTextColor={theme.muted} style={{minHeight:48,borderWidth:1,borderColor:theme.border,borderRadius:theme.radius.control,paddingHorizontal:12,color:theme.foreground,backgroundColor:theme.input}}/></View>)}
            </>:<><Text accessibilityRole="alert" style={{color:theme.muted}}>{coverError||"Member appearance is unavailable."}</Text><Button secondary onPress={()=>setRevision(value=>value+1)}>Retry appearance</Button></>}
          </View>
          <View style={{gap:theme.spacing.sm,paddingVertical:theme.spacing.sm}}>
            <Text accessibilityRole="header" style={{...type("action","Profile details"),color:theme.accentText}}>Profile details</Text>
            {field("display_name",80)}{field("bio",500,true)}
          </View>
          {privateProfileRole(profile.account_type) ? <Text style={{color:theme.muted}}>Your account uses a private profile.</Text> : fold("Who can see your profile?",<>
            <View accessibilityRole="radiogroup" accessibilityLabel="Player profile visibility" style={{gap:8}}>
              {values.profile_visibility === "private" && <Text style={{color:theme.muted}}>Private profile. Your saved private visibility stays in place unless you select another option.</Text>}
              {(["public","players_only"] as const).map(value=><Pressable key={value} accessibilityRole="radio" accessibilityLabel={value==="public"?"Public profile":"Players only"} accessibilityState={{checked:values.profile_visibility===value,disabled:pending}} disabled={pending} onPress={()=>change("profile_visibility",value)} style={{minHeight:48,justifyContent:"center",padding:12,gap:3,borderWidth:1,borderColor:values.profile_visibility===value?theme.accent:theme.border,borderRadius:12}}>
                <Text style={{color:theme.foreground,fontWeight:"700"}}>{value==="public"?"Public profile":"Players only"}{values.profile_visibility===value?" ✓":""}</Text>
                <Text style={{...theme.type.caption,color:theme.muted}}>{value==="public"?"Allows people outside the verified player community to view eligible profile information.":"Limits eligible profile information to players under HoopCheck’s access rules."}</Text>
              </Pressable>)}
            </View>
          </>,"Manage who can see your profile")}
          {fold("Background",<>{field("hometown",120)}<ProfileOptionPicker label="Nationality" value={values.nationality} disabled={pending} options={countryOptions} onSelect={value=>change("nationality",value)}/></>)}
          {profile.account_type==="player"?fold("Basketball career",<><ProfileOptionPicker label="Position" value={values.position} disabled={pending} options={positionOptions} onSelect={value=>change("position",value)}/>{field("height", 24)}<View style={{gap:8}}><Text style={{color:theme.muted}}>Height display units (this device)</Text><View accessibilityRole="radiogroup" style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>{(["metric","imperial"] as const).map(unit=><Pressable key={unit} accessibilityRole="radio" accessibilityState={{checked:measurementSystem===unit,disabled:!preferencesReady||unitsBusy}} disabled={!preferencesReady||unitsBusy} onPress={()=>{setUnitsBusy(true);setUnitsError("");void updatePreferences({measurementSystem:unit}).catch(()=>setUnitsError("Couldn’t save measurement units. Try again.")).finally(()=>setUnitsBusy(false));}} style={{minHeight:48,padding:12,borderRadius:12,borderWidth:1,borderColor:measurementSystem===unit?theme.accent:theme.border}}><Text style={{color:theme.foreground}}>{unit==="metric"?"Metric (cm)":"Imperial (ft/in)"}</Text></Pressable>)}</View><Text style={{color:theme.muted}}>{heightPreview(values.height,measurementSystem) ? `Approximate height: ${heightPreview(values.height,measurementSystem)}` : "Enter an explicit unit (for example 193 cm or 6 ft 4 in) to preview a conversion."} Saved height is not changed by this preference.</Text>{unitsError?<Text accessibilityRole="alert" style={{color:theme.foreground}}>{unitsError}</Text>:null}</View><Text style={{ color: theme.muted }}>Professional years: {profile.years_pro || "Not set"}. Changes require verification.</Text><ProfileOptionPicker label="Current country" value={values.current_country} disabled={pending} options={countryOptions} onSelect={value=>change("current_country",value)}/>{toggle("current_country_public", "Show current country publicly")}{careerEntry?null:currentTeamControls}</>,"Position, height, and current team"):null}
          {profile.account_type==="coach"?fold("Coaching career",field("experience_summary",1000,true)):null}
          {fold("Basketball interests",<>{field("favorite_teams",500)}{field("favorite_leagues",500)}{field("interests",500,true)}</>)}
          {(profile.account_type==="player"||profile.account_type==="coach")?<Pressable accessibilityRole="link" onPress={()=>router.push("/account/verification")} style={{minHeight:44,justifyContent:"center"}}><Text style={{color:theme.accentText,fontWeight:"700"}}>Identity & professional verification →</Text></Pressable>:null}
          {hasDraft?<Button secondary disabled={pending||mediaBusy} onPress={discard}>Discard draft and reload</Button>:null}
        </>}
        </ScrollView>
      </SafeAreaView>
    </KeyboardAvoidingView>
  </View>;
}
function EditSection({title,detail,children}:{title:string;detail?:string;children:ReactNode}){
  const theme=useEntryTheme();
  const [expanded,setExpanded]=useState(false);
  return <View style={{borderBottomWidth:1,borderColor:theme.border}}>
    <Pressable accessibilityRole="button" accessibilityLabel={title} accessibilityState={{expanded}} onPress={()=>setExpanded(value=>!value)} style={{minHeight:52,flexDirection:"row",alignItems:"center",gap:8}}>
      <View style={{flex:1,minWidth:0}}><Text style={{...theme.type.section,color:theme.foreground}}>{title}</Text>{detail?<Text style={{color:theme.muted}}>{detail}</Text>:null}</View>
      <Ionicons name={expanded?"chevron-up":"chevron-down"} size={18} color={theme.muted}/>
    </Pressable>
    {expanded?<View style={{gap:theme.spacing.sm,paddingBottom:theme.spacing.md}}>{children}</View>:null}
  </View>;
}

const fieldNames = { display_name: "Display name", bio: "Bio", hometown: "Hometown", nationality: "Nationality", favorite_teams: "Favorite teams", favorite_leagues: "Favorite leagues", interests: "Interests and specialties", experience_summary: "Coaching experience", position: "Position", height: "Height", current_country: "Current country", current_team: "Current team" } as const;
