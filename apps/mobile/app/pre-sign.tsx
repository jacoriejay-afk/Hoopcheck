import { useEffect, useState } from "react";
import { Linking, Platform, Pressable, ScrollView, Text, View } from "react-native";
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { preSignChecks, preSignTeam, preSignChecklistKey, preSignNativeResearch, type PreSignTeam } from "../../../lib/pre-sign/checks";
import { Button, GlassCard } from "../src/primitives";
import { NativeContractRedFlagCheck } from "../components/NativeContractRedFlagCheck";
import { motion } from "../src/motion/config";
import { courtsideFeatures } from "../src/native/courtsideFeatures";
import { useMotionSetting } from "../src/motion/Provider";
import { useEntryTheme } from "../src/theme";

const progressEasing = Easing.bezier(0.23, 1, 0.32, 1);

type CheckId = (typeof preSignChecks)[number]["id"];

export default function PreSignScreen() {
  const params=useLocalSearchParams<{directory?:string|string[];teamId?:string|string[]}>();
  const team=preSignTeam(params.directory,params.teamId);
  return <PreSignChecklist key={preSignChecklistKey(team)} team={team}/>;
}
function PreSignChecklist({team}:{team:PreSignTeam|null}) {
  const theme = useEntryTheme();
  const router = useRouter();
  const reduced = useMotionSetting();
  const [reviewed, setReviewed] = useState<CheckId[]>([]);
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
      contentContainerStyle={{ padding: theme.spacing.lg, gap: theme.spacing.md }}
    >
      <Text style={{ color: theme.muted, ...theme.type.body }}>Research the club and the offer before you commit.</Text>
      <Text accessibilityLiveRegion="polite" style={{ color: theme.accent, fontWeight: "700" }}>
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
      </View>
      {team?<GlassCard><Text accessibilityRole="header" style={{color:theme.foreground,...theme.type.section}}>{team.directory==="women"?"Women’s":"Men’s"} club research</Text><Text style={{color:theme.muted}}>Research the selected club using its available profile, roster and review information. Existing account permissions apply; missing information is not verification.</Text><Button secondary onPress={()=>router.push(team.directory==="women"?{pathname:"/womens/[id]",params:{id:team.id}}:{pathname:"/teams/[id]",params:{id:team.id}})}>Open selected club</Button><Button secondary onPress={()=>router.replace("/pre-sign")}>General checklist</Button></GlassCard>:null}
      {preSignChecks.map(check => {
        const checked = reviewed.includes(check.id);
        const research=preSignNativeResearch(check,team,courtsideFeatures.teamRosterHistory);
        const label=research.label;
        return (
          <GlassCard key={check.id} style={{ gap: theme.spacing.sm }}>
            <Text accessibilityRole="header" style={{ color: theme.foreground, ...theme.type.section }}>{check.title}</Text>
            <Text style={{ color: theme.muted, ...theme.type.body }}>{check.detail}</Text>
            <Pressable accessibilityRole="link" accessibilityLabel={label} onPress={() => {setLinkError("");if(research.kind==="web")void Linking.openURL(research.url).catch(()=>setLinkError("The website could not open. Try again or browse the club in HoopCheck."));else router.push(research.destination);}} style={{minHeight:44,flexDirection:"row",alignItems:"center",gap:8}}>
              <Text style={{color:theme.accent,fontWeight:"700"}}>{label}</Text><Ionicons name="arrow-forward" size={16} color={theme.accent}/>
            </Pressable>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={check.title + " reviewed"}
              {...(Platform.OS === "web" ? { "aria-checked": checked } : { accessibilityState: { checked } })}
              onPress={() => setReviewed(current => current.includes(check.id) ? current.filter(id => id !== check.id) : [...current, check.id])}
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
      <Text style={{ color: theme.muted, ...theme.type.body }}>This checklist is personal research, not verification or a guarantee of a safe contract. Selections are kept while this screen is open.</Text>
      <Button secondary disabled={reviewed.length === 0} onPress={() => setReviewed([])}>Reset checklist</Button>
      <NativeContractRedFlagCheck />
    </ScrollView>
  );
}
