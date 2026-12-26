import { guardNativeExternalAction } from "../src/native/reviewRawEffects";
import { PremiumOfferCompare } from "../components/PremiumOfferCompare";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useActiveScreen } from "../src/native/useActiveScreen";
import { GlassSurface } from "../components/GlassSurface";
import { useEffect, useRef, useState } from "react";
import AsyncStorage from "../src/lib/scopedAsyncStorage";
import { Linking, Platform, Pressable, ScrollView, View } from "react-native";
import { AppText as Text } from "../components/AppText";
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
  const theme = useEntryTheme();
  const router = useRouter();
  const reduced = useMotionSetting();
  const { account } = useNativeAccount();
  const active = useActiveScreen();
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
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ width:"100%",maxWidth:680,alignSelf:"center",padding:theme.spacing.lg,paddingBottom:32,gap:theme.spacing.md }}
    >
      <Text style={{ color: theme.muted, ...theme.type.body }}>Research the club and the offer before you commit.</Text>
      {!ready&&!storageError?<Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>Loading saved checklist…</Text>:null}
      {storageError?<><Text accessibilityRole="alert" style={{color:theme.foreground}}>{storageError}</Text><Button secondary disabled={busy} onPress={()=>{setStorageError("");setRevision(value=>value+1);}}>Reload checklist</Button></>:null}
      <GlassSurface navigation branded style={{padding:14,gap:10,borderRadius:20}}><Text accessibilityLiveRegion="polite" style={{ color: theme.accentText, fontWeight: "700" }}>
        {reviewed.length} of {preSignChecks.length} reviewed
      </Text>
      <View aria-hidden testID="pre-sign-progress" style={{
        height: 6, backgroundColor: theme.border, borderRadius: 3, overflow: "hidden",
      }}>
        <Animated.View testID="pre-sign-progress-fill" style={[{
          flex: 1,
          backgroundColor: theme.accent,
          borderRadius: 3,
          transformOrigin: "left center",
        }, fillStyle]} />
      </View></GlassSurface>
      {team?<GlassCard><Text accessibilityRole="header" style={{color:theme.foreground,...theme.type.section}}>{team.directory==="women"?"Women’s":"Men’s"} club research</Text><Text style={{color:theme.muted}}>Research the selected club using its available profile and review information. Existing account permissions apply; missing information is not verification.</Text><Button secondary onPress={()=>router.push(team.directory==="women"?{pathname:"/womens/[id]",params:{id:team.id}}:{pathname:"/teams/[id]",params:{id:team.id}})}>Open selected club</Button><Button secondary onPress={()=>router.replace("/pre-sign")}>General checklist</Button></GlassCard>:null}
      {process.env.EXPO_PUBLIC_HOOPCHECK_PREMIUM_OFFER_COMPARE==="true"&&active&&owner&&account?.user.id===owner&&account.user.accountType==="player"&&account.hasPaidMembership&&account.tier==="premium"?<PremiumOfferCompare key={owner}/>:null}
      {preSignChecks.map(check => {
        const checked = reviewed.includes(check.id);
        const research=preSignNativeResearch(check,team,courtsideFeatures.teamRosterHistory,process.env.EXPO_PUBLIC_HOOPCHECK_API_URL??"");
        const label=research.label;
        return (
          <GlassCard key={check.id} style={{ gap: theme.spacing.sm }}>
            <Text accessibilityRole="header" style={{ color: theme.foreground, ...theme.type.section }}>{check.title}</Text>
            <Text style={{ color: theme.muted, ...theme.type.body }}>{check.detail}</Text>
            {check.id==="pay"&&team?.directory==="men"&&owner?<PreSignPayHistory key={owner+team.id} teamId={team.id} owner={owner}/>:null}
            <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={() => {setLinkError("");if(research.kind==="web")void guardNativeExternalAction(()=>Linking.openURL(research.url)).catch(()=>setLinkError("The website could not open. Try again or browse the club in HoopCheck."));else router.push(research.destination);}} style={{minHeight:44,flexDirection:"row",alignItems:"center",gap:8}}>
              <Text style={{color:theme.accentText,fontWeight:"700",flex:1,minWidth:0}}>{label}</Text><Ionicons accessible={false} name="arrow-forward" size={16} color={theme.accent}/>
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
              <Ionicons accessible={false} name={checked ? "checkbox" : "square-outline"} size={24} color={theme.accent} />
              <Text style={{ color: theme.foreground, flexShrink:1 }}>{checked ? "Reviewed" : "Mark reviewed"}</Text>
            </Pressable>
          </GlassCard>
        );
      })}
      {linkError?<Text accessibilityRole="alert" style={{color:theme.foreground}}>{linkError}</Text>:null}
      <Text style={{ color: theme.muted, ...theme.type.body }}>This checklist is personal research, not verification or a guarantee of a safe contract. {storageKey?"Checklist selections are saved on this device for your account, not synced to HoopCheck. Reset to clear them.":"Selections are temporary until a verified account is available."}</Text>
      <Button secondary disabled={busy||(!ready&&!storageError)||(ready&&reviewed.length===0)} onPress={() => void changeChecklist(null)}>Reset checklist</Button>
      <NativeContractRedFlagCheck />
    </ScrollView>
  );
}
