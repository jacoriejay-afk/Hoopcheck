import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Linking, Platform, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { preSignChecks, preSignTeam, preSignChecklistKey, preSignNativeResearch, type PreSignTeam } from "../../../lib/pre-sign/checks";
import {PreSignPayHistory} from "../components/PreSignPayHistory";
import { Button, GlassCard } from "../src/primitives";
import { NativeContractRedFlagCheck } from "../components/NativeContractRedFlagCheck";
import { motion } from "../src/motion/config";
import { courtsideFeatures } from "../src/native/courtsideFeatures";
import { useMotionSetting } from "../src/motion/Provider";
import { useEntryTheme } from "../src/theme";
import { useMfaSession } from "../src/native/mfa";
import { createNativePreSignProgress, nativePreSignProgressKey } from "../src/native/preSignProgress";

const checklistStorage = createNativePreSignProgress(AsyncStorage);

const progressEasing = Easing.bezier(0.23, 1, 0.32, 1);

type CheckId = (typeof preSignChecks)[number]["id"];

export default function PreSignScreen() {
  const params=useLocalSearchParams<{directory?:string|string[];teamId?:string|string[]}>();
  const team=preSignTeam(params.directory,params.teamId);
  const security=useMfaSession();
  const storageKey=nativePreSignProgressKey(security.phase==="ready"?security.owner:null,team);
  return <PreSignChecklist key={storageKey??preSignChecklistKey(team)+":temporary:"+(security.owner??"guest")} team={team} storageKey={storageKey} owner={security.phase==="ready"?security.owner:null}/>;
}
function PreSignChecklist({team,storageKey,owner}:{team:PreSignTeam|null;storageKey:string|null;owner:string|null}) {
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
  const theme = useEntryTheme();
  const router = useRouter();
  const reduced = useMotionSetting();
  const [reviewed, setReviewed] = useState<CheckId[]>([]);
  const [ready,setReady]=useState(!storageKey),[busy,setBusy]=useState(false),[storageError,setStorageError]=useState(""),[revision,setRevision]=useState(0);
  const mounted=useRef(false),locked=useRef(false);
  useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
  useEffect(()=>{
    if(!storageKey)return;
    let active=true;
    void checklistStorage.load(storageKey).then(value=>{if(active){setReviewed(value);setReady(true);setStorageError("");}}).catch(()=>{if(active){setReady(false);setStorageError("Could not load the saved checklist. Retry or explicitly reset it.");}});
    return()=>{active=false;};
  },[storageKey,revision]);
  async function changeChecklist(id:CheckId|null){
    if(!storageKey){setReviewed(current=>id===null?[]:current.includes(id)?current.filter(item=>item!==id):[...current,id]);return;}
    if(locked.current||(!ready&&id!==null))return;
    locked.current=true;setBusy(true);setStorageError("");
    try{
      const value=await (id===null?checklistStorage.reset(storageKey):checklistStorage.toggle(storageKey,id));
      if(mounted.current){setReviewed(value);setReady(true);}
    }catch{if(mounted.current){setReady(false);setStorageError("Could not confirm saved progress. Reload before making another change, or reset the saved checklist.");}}
    finally{locked.current=false;if(mounted.current)setBusy(false);}
  }
  const [linkError,setLinkError]=useState("");
  const progress = reviewed.length / preSignChecks.length;
  const fill = useSharedValue(0);
  useEffect(() => {
    fill.set(reduced ? progress : withTiming(progress, { duration: motion.progress, easing: progressEasing }));
  }, [fill, progress, reduced]);
  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.get() }] }));
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.background }}
      contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.md, maxWidth:680,width:"100%",alignSelf:"center" }}
    >
      <GlassCard style={{gap:theme.spacing.sm,borderRadius:theme.radius.hero}}><Text style={{color:theme.accentText,fontSize:11,fontWeight:"700",letterSpacing:1.4}}>HOOPCHECK · PLAYER INTELLIGENCE</Text><Text accessibilityRole="header" style={{...theme.type.display,color:theme.foreground}}>Research before you commit.</Text><Text style={{ color: theme.muted, ...theme.type.body }}>One decision. Six checks. Research the club and the offer before you commit.</Text></GlassCard>
      {!ready&&!storageError?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>Loading saved checklist…</Text>:null}
      {storageError?<><Text accessibilityRole="alert" style={{color:theme.foreground}}>{storageError}</Text><Button secondary disabled={busy} onPress={()=>{setStorageError("");setRevision(value=>value+1);}}>Reload checklist</Button></>:null}
      <Text accessibilityLiveRegion="polite" style={{ color: theme.accentText, fontWeight: "700" }}>
        {reviewed.length} of {preSignChecks.length} reviewed
      </Text>
      <View accessibilityRole="progressbar" accessibilityLabel="Pre-sign checklist progress" accessibilityValue={{min:0,max:preSignChecks.length,now:reviewed.length}} testID="pre-sign-progress" style={{
        height: 6, backgroundColor: theme.border, borderRadius: 3, overflow: "hidden",
      }}>
        <Animated.View testID="pre-sign-progress-fill" style={[{
          flex: 1,
          backgroundColor: theme.accent,
          borderRadius: 3,
          transformOrigin: "left center",
        }, fillStyle]} />
      </View>
      {team?<GlassCard><Text accessibilityRole="header" style={{color:theme.foreground,...theme.type.section}}>{team.directory==="women"?"Women’s":"Men’s"} club research</Text><Text style={{color:theme.muted}}>Research the selected club using its available profile, roster and review information. Existing account permissions apply; missing information is not verification.</Text><Button secondary onPress={()=>router.push(team.directory==="women"?{pathname:"/womens/[id]",params:{id:team.id}}:{pathname:"/teams/[id]",params:{id:team.id}})}>Open selected club</Button><Button secondary onPress={()=>router.replace("/pre-sign")}>{ft("General checklist")}</Button></GlassCard>:null}
      {preSignChecks.map(check => {
        const checked = reviewed.includes(check.id);
        const research=preSignNativeResearch(check,team,courtsideFeatures.teamRosterHistory,process.env.EXPO_PUBLIC_HOOPCHECK_API_URL??"");
        const label=research.label;
        return (
          <GlassCard key={check.id} style={{ gap: theme.spacing.sm }}>
            <Text accessibilityRole="header" style={{ color: theme.foreground, ...theme.type.section }}>{check.title}</Text>
            <Text style={{ color: theme.muted, ...theme.type.body }}>{check.detail}</Text>
            {check.id==="pay"&&team?.directory==="men"&&owner?<PreSignPayHistory key={owner+team.id} teamId={team.id} owner={owner}/>:null}
            {check.id==="references"&&owner&&process.env.EXPO_PUBLIC_HOOPCHECK_PLAYER_REFERENCES_ENABLED==="true"?<><Text style={{color:theme.muted}}>Request private consent in HoopChat from an accepted, eligible verified player connection. Consent is not an endorsement.</Text><Button secondary onPress={()=>router.push("/messages")}>Open private reference conversations</Button></>:null}
            <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={() => {setLinkError("");if(research.kind==="web")void Linking.openURL(research.url).catch(()=>setLinkError("The website could not open. Try again or browse the club in HoopCheck."));else router.push(research.destination);}} style={{minHeight:44,flexDirection:"row",alignItems:"center",gap:8}}>
              <Text style={{color:theme.accentText,fontWeight:"700"}}>{label}</Text><Ionicons name="arrow-forward" size={16} color={theme.accent}/>
            </Pressable>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={check.title + " reviewed"}
              {...(Platform.OS === "web" ? { "aria-checked": checked } : { accessibilityState: { checked, disabled: !ready || busy } })}
              disabled={!ready||busy}
              onPress={() => void changeChecklist(check.id)}
              style={({ pressed }) => ({
                minHeight: 48, flexDirection: "row", alignItems: "center", gap: theme.spacing.sm,
                opacity: pressed ? 0.7 : 1,
              })}
            >
              <Ionicons name={checked ? "checkbox" : "square-outline"} size={24} color={theme.accent} />
              <Text style={{ color: theme.foreground }}>{checked ? "Reviewed" : "Mark reviewed"}</Text>
            </Pressable>
          </GlassCard>
        );
      })}
      {linkError?<Text accessibilityRole="alert" style={{color:theme.foreground}}>{linkError}</Text>:null}
      <Text style={{ color: theme.muted, ...theme.type.body }}>This checklist is personal research, not verification or a guarantee of a safe contract. {storageKey?"Checklist selections are saved on this device for your account, not synced to HoopCheck. Reset to clear them.":"Selections are temporary until a verified account is available."}</Text>
      <Button secondary disabled={busy||(!ready&&!storageError)||(ready&&reviewed.length===0)} onPress={() => void changeChecklist(null)}>{ft("Reset checklist")}</Button>
      <NativeContractRedFlagCheck />
    </ScrollView>
  );
}
