import { showPublicScheduleLink } from "../../../lib/game-schedule/release";
import { Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useEntryTheme } from "../src/theme";
import {nativeArenaSelfEnabled} from "../src/native/arenaSelfCheckIn";
import {nativeArenaClubEnabled} from "../src/native/arenaClubSetup";

type Destination = "/account" | "/teams" | "/players" | "/fan-live" | "/messages" |
  "/feed" | "/leagues" | "/team-hub/groups" | "/hoopgroups" | "/account/verification" | "/pre-sign" |
  "/account/team-hq-staff" | "/account/attendance" | "/account/arena-club-setup" | "/account/attendance-privacy";
type Shortcut = { label: string; href: Destination; icon: "person-outline" | "basketball-outline" |
  "chatbubble-ellipses-outline" | "people-outline" | "flash-outline" | "search-outline" | "shield-checkmark-outline" };
const map: Record<string, { heading: string; links: Shortcut[] }> = {
  player: { heading: "PLAYER HQ", links: [
    { label: "My profile", href: "/account", icon: "person-outline" },
    { label: "Verification", href: "/account/verification", icon: "shield-checkmark-outline" },
    { label: "Pre-Sign Check", href: "/pre-sign", icon: "shield-checkmark-outline" },
    { label: "Research clubs", href: "/teams", icon: "search-outline" },
    { label: "HoopChat", href: "/messages", icon: "chatbubble-ellipses-outline" }] },
  fan: { heading: "FAN HQ", links: [
    { label: "Game Schedule", href: "/fan-live", icon: "flash-outline" },
    { label: "My club groups", href: "/team-hub/groups", icon: "people-outline" },
    { label: "Teams", href: "/teams", icon: "basketball-outline" }] },
  coach: { heading: "COACH HQ", links: [
    { label: "Discover players", href: "/players", icon: "person-outline" },
    { label: "Verification", href: "/account/verification", icon: "shield-checkmark-outline" },
    { label: "Clubs", href: "/teams", icon: "basketball-outline" },
    { label: "HoopChat", href: "/messages", icon: "chatbubble-ellipses-outline" }] },
  agent: { heading: "AGENT HQ", links: [
    { label: "Find talent", href: "/players", icon: "search-outline" },
    { label: "Leagues", href: "/leagues", icon: "basketball-outline" },
    { label: "HoopChat", href: "/messages", icon: "chatbubble-ellipses-outline" }] },
  scout: { heading: "SCOUT HQ", links: [
    { label: "Find talent", href: "/players", icon: "search-outline" },
    { label: "Leagues", href: "/leagues", icon: "basketball-outline" },
    { label: "HoopChat", href: "/messages", icon: "chatbubble-ellipses-outline" }] },
  manager: { heading: "TEAM HQ", links: [
    { label: "My clubs", href: "/teams", icon: "basketball-outline" },
    { label: "Manage club fans", href: "/team-hub/groups", icon: "people-outline" },
    { label: "Messages", href: "/messages", icon: "chatbubble-ellipses-outline" }] },
};
map.club_admin = map.manager;

/** Navigation only. Every destination enforces its own backend membership/role access. */
export function RoleHub() {
  const theme = useEntryTheme();
  const router = useRouter();
  const { account } = useNativeAccount();
  const workspace = account ? map[account.user.accountType] : null;
  if (!workspace || !account) return null; // Never infer a role from unverified auth metadata.
  const links: Shortcut[] = [...workspace.links];
  if (process.env.EXPO_PUBLIC_TEAM_HQ_STAFF_ACCEPTED === "true" && ["coach","manager"].includes(account.user.accountType)) links.push({label:"Club staff",href:"/account/team-hq-staff",icon:"people-outline"});
  if (account.features.canReadHoopFeed && !links.some(link=>link.href==="/feed")) links.push({label:"HoopFeed",href:"/feed",icon:"chatbubble-ellipses-outline"});
  if (account.features.canUseLiveGameHub && !links.some(link=>link.href==="/fan-live")) links.push({label:"Game Schedule",href:"/fan-live",icon:"flash-outline"});
  if (["player","fan"].includes(account.user.accountType) && ((nativeArenaSelfEnabled && account.features.canUseLiveGameHub) || process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_CHECKIN_ENABLED==="true" || process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_PRIVACY_ENABLED==="true" || process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_SELF_PRIVACY_ENABLED==="true" || (process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_SUBMISSION_ENABLED==="true" && account.features.canUseLiveGameHub))) links.push({label:"Arena Check-in",href:"/account/attendance",icon:"basketball-outline"});
  if (process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_SELF_PRIVACY_ENABLED==="true") links.push({label:"Attendance privacy",href:"/account/attendance-privacy",icon:"shield-checkmark-outline"});
  if (nativeArenaClubEnabled && ["coach","manager","club_admin","admin"].includes(account.user.accountType)) links.push({label:"Arena club setup",href:"/account/arena-club-setup",icon:"basketball-outline"});
  if (process.env.EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED === "true") links.push({label:"HoopGroups",href:"/hoopgroups",icon:"people-outline"});
  return <View style={{gap:10,marginVertical:10,borderTopWidth:1,borderColor:theme.border,paddingTop:12}}>
    <View style={{flexDirection:"row",alignItems:"center",gap:7}}>
      <View style={{width:3,height:20,borderRadius:2,backgroundColor:"#FF7B36"}}/>
      <Text accessibilityRole="header" style={{color:theme.foreground,
        ...theme.type.section}}>{workspace.heading}</Text>
    </View>
    <View style={{flexDirection:"row",flexWrap:"wrap",gap:8}}>
      {links.filter(item=>showPublicScheduleLink(item.href)).map(item=><Pressable key={item.href} accessibilityRole="link"
        accessibilityLabel={item.label} onPress={()=>router.push(item.href)}
        style={({pressed})=>({minHeight:49,width:"48%",paddingHorizontal:10,paddingVertical:9,borderRadius:12,
          borderWidth:1,borderColor:theme.border,
          backgroundColor:theme.surface,flexDirection:"row",alignItems:"center",
          gap:6,opacity:pressed?.72:1})}>
        <Ionicons name={item.icon} size={17} color={theme.accent}/>
        <Text style={{color:theme.foreground,fontFamily:theme.type.ui.fontFamily,
          fontWeight:"700",fontSize:12,flex:1}}>{item.label}</Text>
      </Pressable>)}
    </View>
  </View>;
}
