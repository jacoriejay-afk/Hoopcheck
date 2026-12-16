import { Text, View, Platform } from "react-native";
import { privateCaptureAllowed } from "../src/native/privateVideoCapture";
import { nativeCameraEnabled } from "../src/native/cameraCapture";
import { highlightRendererAvailable } from "../src/native/highlightExport";
import { useRouter, type Href } from "expo-router";
import { CourtCardPress } from "./CourtCardPress";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { discoveryText } from "../src/native/discoveryCopy";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeCareerClaimsEnabled } from "../src/native/careerClaims";
import { nativeVerifiedRosterEnabled } from "../src/native/verifiedClubRoster";
import { nativeCuratedReelsEnabled } from "../src/native/nativeReelCatalog";
import { nativeArenaSelfEnabled } from "../src/native/arenaSelfCheckIn";
import { nativeArenaClubEnabled } from "../src/native/arenaClubSetup";
import { nativeMarketAvailability } from "../src/native/playerMarketTransport";
import { marketRole, PLAYER_MARKET_NAVIGATION_ACCEPTED } from "../../../lib/player-market/player-market-release";
import { nativeReelSubmissionsEnabled } from "../src/native/reelSubmissions";
import { NATIVE2_ENABLED } from "../src/lib/native2/contracts";

type Feature = { title:string; href:Href; group:string; available:boolean; eligible?:boolean; aliases?:string[] };
export function FeatureDiscovery({ query="" }: {query?:string}) {
 const {account,loading}=useNativeAccount();
 const {language}=useNativeLanguage();
 const theme=useEntryTheme();
 const router=useRouter();
 const ft=(label:string)=>discoveryText(language,label)??nativeFeatureText(language,label);
 const direction=nativeDirection(language);
 const textAlign=direction==="rtl"?"right":"left";
 if(loading||!account)return null;
 const role=account.user.accountType;
 const player=role==="player",fan=role==="fan",coach=role==="coach",agent=role==="agent"||role==="scout";
 const rows:Feature[]=[
  {title:"HoopFeed",href:"/feed",group:"Community",available:account.features.canReadHoopFeed},
  {title:"HoopChat",href:"/messages",group:"Community",available:true},
  {title:"HoopGroups",href:"/hoopgroups",group:"Community",available:true},
  {title:"Connections",href:"/connections",group:"Community",available:true},
  {title:"HoopReels",href:"/reels",group:"Create",available:account.features.canReadHoopFeed&&nativeCuratedReelsEnabled},
  {title:"Creator Studio",href:"/account/creator-studio",group:"Create",available:true},
  {title:"HoopCam",href:{pathname:"/account/highlight-camera",params:{capture:"1"}},group:"Create",available:NATIVE2_ENABLED.highlightCamera&&privateCaptureAllowed("highlight",role,Platform.OS,nativeCameraEnabled)&&highlightRendererAvailable(),eligible:player},
  {title:"My Reel submissions",href:"/account/reel-submissions",group:"Create",available:nativeReelSubmissionsEnabled,eligible:player},
  {title:"Game Schedule",href:"/fan-live",group:"Basketball tools",available:account.features.canUseLiveGameHub},
  {title:"Arena Check-in",href:"/account/attendance",group:"Basketball tools",eligible:player||fan,available:
    (account.features.canUseLiveGameHub&&(nativeArenaSelfEnabled||process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_SUBMISSION_ENABLED==="true"))||
    process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_CHECKIN_ENABLED==="true"||
    process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_PRIVACY_ENABLED==="true"||
    process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_SELF_PRIVACY_ENABLED==="true"},
  {title:"HoopWorld",href:"/account/hoopworld",group:"Basketball tools",available:true,aliases:["world","globe","countries","global basketball"]},
  {title:"HoopCheck Intelligence",href:"/account/intelligence",group:"Basketball tools",available:process.env.EXPO_PUBLIC_HOOPCHECK_INTELLIGENCE_ENABLED==="true",aliases:["intelligence","basketball guidance","contract research","scam protection"]},
  {title:"Find a league to review",href:"/leagues",group:"Career",eligible:player,available:true,aliases:["league reviews","write league review"]},
  {title:"Business Opportunities",href:"/account/business-opportunities",group:"Account",available:true,aliases:["sponsorship","partners","ambassadors","business inquiry"]},
  {title:"Verification Video",href:"/account/verification-video",group:"Career",eligible:player||coach,available:NATIVE2_ENABLED.verificationVideo},
  {title:"Travel Mode",href:"/account/travel-mode",group:"Basketball tools",available:NATIVE2_ENABLED.travelMode},
  {title:"Watchlist",href:"/account/watchlist",group:"Basketball tools",available:true},
  {title:"Player Market",href:"/player-market",group:"Basketball tools",eligible:!!marketRole(role),available:PLAYER_MARKET_NAVIGATION_ACCEPTED&&nativeMarketAvailability()==="ready"},
  {title:"Verification Center",href:"/account/verification",group:"Career",eligible:player||coach,available:true},
  {title:"Coach Placement",href:"/account/coach-placement",group:"Career",eligible:coach,available:true},
  {title:"Private career history",href:"/account/career-history",group:"Career",eligible:player,available:nativeCareerClaimsEnabled||nativeVerifiedRosterEnabled},
  {title:"Career Passport",href:{pathname:"/players/[id]",params:{id:account.user.id}},group:"Career",eligible:player,available:true},
  {title:"Pre-Sign Check",href:"/pre-sign",group:"Career",eligible:player,available:true},
  {title:"Find a team to review",href:"/teams",group:"Career",eligible:player,available:true},
  {title:"Fan HQ",href:{pathname:"/dashboard",params:{workspace:"fan"}},group:"Workspaces",eligible:fan,available:true},
  {title:"Agents HQ",href:"/account/agents-hq",group:"Workspaces",eligible:agent,available:true},
  {title:"Agent Studio",href:"/account/agent-studio",group:"Workspaces",eligible:agent,available:true},
  {title:"Club staff",href:"/account/team-hq-staff",group:"Workspaces",eligible:coach||role==="manager",available:process.env.EXPO_PUBLIC_TEAM_HQ_STAFF_ACCEPTED==="true"},
  {title:"Arena club setup",href:"/account/arena-club-setup",group:"Workspaces",eligible:coach||role==="manager"||role==="club_admin"||role==="admin",available:nativeArenaClubEnabled},
  {title:"Owner HQ",href:"/account/owner-hq",group:"Workspaces",eligible:!!account.workspaces?.owner,available:true},
  {title:"Ambassador HQ",href:"/account/ambassador-hq",group:"Workspaces",eligible:!!account.workspaces?.ambassador,available:true},
  {title:"Membership",href:"/membership",group:"Account",available:true},
  {title:"Settings",href:"/settings",group:"Account",available:true},
  {title:"Edit profile",href:"/account/edit",group:"Account",available:true},
  {title:"Security",href:"/account/security",group:"Account",available:true},
  {title:"Alerts",href:"/notifications",group:"Account",available:true},
  {title:"Privacy Center",href:"/account/privacy-center",group:"Account",available:true},
  {title:"Support",href:"/account/support",group:"Account",available:true},
 ];
 const term=query.trim().toLocaleLowerCase();
 const visible=rows.filter(item=>item.eligible!==false&&(!term||[item.title,ft(item.title),item.group,ft(item.group),...(item.aliases??[])].some(value=>value.toLocaleLowerCase().includes(term))));
 if(!visible.length)return null;
 return <View testID="feature-discovery" style={{gap:12,direction}}>
   <Text accessibilityRole="header" style={{textAlign,color:theme.foreground,fontSize:20,fontWeight:"700"}}>{ft("Explore")}</Text>
   {[...new Set(visible.map(item=>item.group))].map(group=><View key={group} style={{gap:6}}>
     <Text accessibilityRole="header" style={{textAlign,color:theme.muted,fontSize:14,fontWeight:"700"}}>{ft(group)}</Text>
     {visible.filter(item=>item.group===group).map(item=>item.available?<CourtCardPress key={item.title} accessibilityRole="link" accessibilityLabel={ft(item.title)} onPress={()=>router.push(item.href)} style={({pressed})=>({minHeight:48,padding:12,borderRadius:theme.radius.control,borderWidth:1,borderColor:theme.border,backgroundColor:pressed?theme.accentSurface:theme.surface,justifyContent:"center"})}><Text style={{textAlign,color:theme.foreground,fontSize:15,fontWeight:"700"}}>{ft(item.title)}</Text></CourtCardPress>:<View key={item.title} accessibilityRole="text" style={{minHeight:48,padding:12,borderRadius:theme.radius.control,borderWidth:1,borderColor:theme.border,backgroundColor:theme.surface,gap:4}}><Text style={{textAlign,color:theme.foreground,fontSize:15,fontWeight:"700"}}>{ft(item.title)}</Text><Text style={{textAlign,color:theme.muted,fontSize:12}}>{ft("Page unavailable")}</Text></View>)}
   </View>)}
 </View>;
}
