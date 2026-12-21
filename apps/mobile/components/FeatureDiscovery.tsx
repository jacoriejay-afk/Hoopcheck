import { gameSchedulePublished } from "../../../lib/game-schedule/release";
import { View, Platform, StyleSheet } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { ComponentProps } from "react";
import { AppText as Text } from "./AppText";
import { normalizeSearch, rankSearch, searchAliases } from "../../../lib/directory/search-relevance";
import { useGlobalGroupSearch } from "../src/native/useGlobalGroupSearch";
import { supabase } from "../src/lib/supabase";
import { privateCaptureAllowed } from "../src/native/privateVideoCapture";
import { nativeCameraEnabled } from "../src/native/cameraCapture";
import { highlightRendererAvailable } from "../src/native/highlightExport";
import { useRouter, type Href } from "expo-router";
import { CourtCardPress } from "./CourtCardPress";
import { useEntryTheme } from "../src/theme";
import { useNativeAccount } from "../src/native/useNativeAccount";
import { canBrowsePlayers } from "../src/native/playerProfiles";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import { discoveryText } from "../src/native/discoveryCopy";
import { nativeDirection } from "../src/native/languageCopy";
import { nativeCareerClaimsEnabled } from "../src/native/careerClaims";
import { nativeVerifiedRosterEnabled } from "../src/native/verifiedClubRoster";
import { photoStoriesEnabled } from "../src/native/photoStories";
import { nativeCuratedReelsEnabled } from "../src/native/nativeReelCatalog";
import { nativeArenaSelfEnabled } from "../src/native/arenaSelfCheckIn";
import {nativeTeamFixtureIntakeEnabled,teamFixtureIntakeRole} from "../src/native/teamFixtureIntake";
import { nativeArenaClubEnabled } from "../src/native/arenaClubSetup";
import { nativeMarketAvailability } from "../src/native/playerMarketTransport";
import { marketRole, PLAYER_MARKET_NAVIGATION_ACCEPTED } from "../../../lib/player-market/player-market-release";
import { nativeReelSubmissionsEnabled } from "../src/native/reelSubmissions";
import { NATIVE2_ENABLED } from "../src/lib/native2/contracts";

const featureIcons:Record<string,ComponentProps<typeof Ionicons>["name"]>={
 "HoopFeed":"grid-outline","HoopChat":"chatbubbles-outline","HoopGroups":"people-circle-outline","Connections":"people-outline","HoopReels":"film-outline","Creator Studio":"videocam-outline","HoopCam":"camera-outline","Game Schedule":"calendar-outline","Arena Check-in":"location-outline","HoopWorld":"globe-outline","HoopCheck Intelligence":"bulb-outline","Travel Mode":"airplane-outline","Watchlist":"bookmark-outline","Player Market":"briefcase-outline","Career Passport":"document-text-outline","Pre-Sign Check":"shield-checkmark-outline","Membership":"diamond-outline","Settings":"settings-outline","Alerts":"notifications-outline","Edit profile":"person-outline","HoopStories":"albums-outline","Verification Center":"shield-checkmark-outline","Find a league to review":"trophy-outline","Find a team to review":"shield-outline","Business Opportunities":"briefcase-outline","Security":"lock-closed-outline","Privacy Center":"shield-outline","Support":"help-circle-outline","Help & Support":"help-circle-outline","Private career history":"time-outline"
};
type Feature = { title:string; href:Href; group:string; available:boolean; eligible?:boolean; aliases?:string[]; releaseHeld?:boolean };
export function FeatureDiscovery({ query="", hidePlayerMarket=false }: {query?:string;hidePlayerMarket?:boolean}) {
 const {account,loading}=useNativeAccount();
 const {language}=useNativeLanguage();
 const theme=useEntryTheme();
 const router=useRouter();
 const ft=(label:string)=>discoveryText(language,label)??nativeFeatureText(language,label);
 const direction=nativeDirection(language);
 const textAlign=direction==="rtl"?"right":"left";
 const groupMatches=useGlobalGroupSearch(supabase,account?.user.id,query,!loading&&process.env.EXPO_PUBLIC_HOOPGROUPS_CHANNELS_ENABLED==="true"&&process.env.EXPO_PUBLIC_HOOPGROUPS_PRIVATE_ACCESS_ENABLED==="true"&&process.env.EXPO_PUBLIC_HOOPGROUPS_DIRECTORY_ENABLED==="true");
 if(loading||!account)return null;
 const role=account.user.accountType;
 const player=role==="player",fan=role==="fan",coach=role==="coach",agent=role==="agent"||role==="scout";
 const rows:Feature[]=[
  ...(query.trim() ? [
    {title:"Professional Teams",href:"/teams" as Href,group:"Basketball tools",available:true},
    {title:"Women’s teams",href:"/womens" as Href,group:"Basketball tools",available:true},
    {title:"Coaches",href:"/coaches" as Href,group:"Basketball tools",available:true},
    {title:"Leagues",href:"/leagues" as Href,group:"Basketball tools",available:true},
    {title:"Women’s leagues",href:"/womens/leagues" as Href,group:"Basketball tools",available:true},
    {title:"Players",href:"/players" as Href,group:"Basketball tools",available:true,eligible:canBrowsePlayers(role)},
  ] : []),
  {title:"HoopFeed",href:"/feed",group:"Community",available:account.features.canReadHoopFeed},
  {title:"HoopChat",href:"/messages",group:"Community",available:true},
  {title:"HoopGroups",href:"/hoopgroups",group:"Community",available:true},
  {title:"Connections",href:"/connections",group:"Community",available:true},
  {title:"HoopReels",href:"/reels",group:"Create",eligible:account.features.canReadHoopFeed,available:account.features.canReadHoopFeed&&nativeCuratedReelsEnabled,releaseHeld:!nativeCuratedReelsEnabled},
  {title:"HoopStories",href:{pathname:"/feed",params:{stories:"1"}},group:"Community",eligible:account.features.canReadHoopFeed,available:account.features.canReadHoopFeed&&photoStoriesEnabled,releaseHeld:!photoStoriesEnabled,aliases:["photo stories","stories"]},
  {title:"Creator Studio",href:"/account/creator-studio",group:"Create",available:true},
  {title:"HoopCam",href:{pathname:"/account/highlight-camera",params:{capture:"1"}},group:"Create",available:NATIVE2_ENABLED.highlightCamera&&privateCaptureAllowed("highlight",role,Platform.OS,nativeCameraEnabled,undefined,account.hasPaidMembership===true)&&highlightRendererAvailable(),eligible:account.hasPaidMembership===true},
  {title:"Creator Studio · Reels",href:{pathname:"/account/creator-studio",params:{section:"reels"}},group:"Create",available:nativeReelSubmissionsEnabled,releaseHeld:!nativeReelSubmissionsEnabled,eligible:player,aliases:["My Reel submissions","Reel submissions","video status"]},
  {title:"Game Schedule",href:"/fan-live",group:"Basketball tools",available:gameSchedulePublished&&account.features.canUseLiveGameHub},
  {title:"Arena Check-in",href:"/account/attendance",group:"Basketball tools",eligible:player||fan,available:
    (account.features.canUseLiveGameHub&&(nativeArenaSelfEnabled||process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_SUBMISSION_ENABLED==="true"))||
    process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_CHECKIN_ENABLED==="true"||
    process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_PRIVACY_ENABLED==="true"||
    process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_SELF_PRIVACY_ENABLED==="true"},
  {title:"HoopWorld",href:"/account/hoopworld",group:"Basketball tools",available:true,aliases:["world","globe","countries","global basketball"]},
  {title:"HoopCheck Intelligence",href:"/account/intelligence",group:"Basketball tools",available:process.env.EXPO_PUBLIC_HOOPCHECK_INTELLIGENCE_ENABLED==="true",aliases:["intelligence","basketball guidance","contract research","scam protection"]},
  {title:"Find a league to review",href:"/leagues",group:"Career",eligible:player&&account.features.canWriteReviews===true,available:true,aliases:["league reviews","write league review"]},
  {title:"Business Opportunities",href:"/account/business-opportunities",group:"Account",available:true,aliases:["sponsorship","partners","ambassadors","business inquiry"]},
  {title:"Travel Mode",href:"/account/travel-mode",group:"Basketball tools",available:NATIVE2_ENABLED.travelMode},
  {title:"Watchlist",href:"/account/watchlist",group:"Basketball tools",available:true},
  {title:"Player Market",href:"/player-market",group:"Basketball tools",eligible:!hidePlayerMarket&&!!marketRole(role),available:PLAYER_MARKET_NAVIGATION_ACCEPTED&&nativeMarketAvailability()==="ready",releaseHeld:nativeMarketAvailability()==="held"},
  {title:"Verification Center",href:"/account/verification",group:"Career",eligible:player||coach,available:true},
  {title:"Coach Placement",href:"/account/coach-placement",group:"Career",eligible:coach,available:true},
  {title:"Career Claims",href:"/account/career-history",group:"Career",eligible:player&&!nativeCareerClaimsEnabled,available:false,releaseHeld:!nativeCareerClaimsEnabled},
  {title:"Private career history",href:"/account/career-history",group:"Career",eligible:player,available:nativeCareerClaimsEnabled||nativeVerifiedRosterEnabled,aliases:[...(nativeCareerClaimsEnabled?["Career Claims"]:[]),"verified affiliations"]},
  {title:"Career Passport",href:{pathname:"/players/[id]",params:{id:account.user.id}},group:"Career",eligible:player,available:true},
  {title:"Pre-Sign Check",href:"/pre-sign",group:"Career",eligible:player,available:true},
  {title:"Find a team to review",href:"/teams",group:"Career",eligible:player,available:true},
  {title:"Fan HQ",href:{pathname:"/dashboard",params:{workspace:"fan"}},group:"Workspaces",eligible:fan,available:true},
  {title:"Agents HQ",href:"/account/agents-hq",group:"Workspaces",eligible:agent,available:true},
  {title:"Agent Studio",href:"/account/agent-studio",group:"Workspaces",eligible:agent,available:true},
  {title:"Club staff",href:"/account/team-hq-staff",group:"Workspaces",eligible:coach||role==="manager",available:process.env.EXPO_PUBLIC_TEAM_HQ_STAFF_ACCEPTED==="true",releaseHeld:process.env.EXPO_PUBLIC_TEAM_HQ_STAFF_ACCEPTED!=="true"},
  {title:"Premium Club Overview",href:"/account/club-admin-overview",group:"Workspaces",eligible:role==="club_admin"&&account.hasPaidMembership&&account.tier==="premium",available:process.env.EXPO_PUBLIC_HOOPCHECK_PREMIUM_CLUB_OVERVIEW==="true",releaseHeld:process.env.EXPO_PUBLIC_HOOPCHECK_PREMIUM_CLUB_OVERVIEW!=="true",aliases:["Club overview","club admin"]},
  {title:"Team fixture proposals",href:"/account/team-fixtures",group:"Workspaces",eligible:teamFixtureIntakeRole(role),available:nativeTeamFixtureIntakeEnabled,releaseHeld:!nativeTeamFixtureIntakeEnabled},
  {title:"Arena club setup",href:"/account/arena-club-setup",group:"Workspaces",eligible:coach||role==="manager"||role==="club_admin"||role==="admin",available:nativeArenaClubEnabled,releaseHeld:!nativeArenaClubEnabled},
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
 const eligible=rows.filter(item=>item.eligible!==false&&item.available);
 const visible=term?rankSearch(eligible,term,item=>({primary:[item.title,ft(item.title),...searchAliases(item.title),...(item.aliases??[])],secondary:[item.group,ft(item.group)]}),true).slice(0,8):eligible;
 // A release hold is not an eligibility failure. Explain exact feature searches
 // without adding a dead link, an upgrade suggestion, or an authorization grant.
 const exactTerm=normalizeSearch(term);
 const held=Platform.OS==="ios"&&exactTerm?rows.filter(item=>item.eligible!==false&&!item.available&&item.releaseHeld&&
   [item.title,ft(item.title),...(item.aliases??[])].some(label=>normalizeSearch(label)===exactTerm)).slice(0,2):[];
 const feedTerm=query.trim().slice(0,100);
 const searchFeed=account.features.canReadHoopFeed&&feedTerm.length>=2&&!feedTerm.startsWith("@");
 if(!visible.length&&!held.length&&!groupMatches.length&&!searchFeed)return null;
 return <View testID="feature-discovery" style={{gap:12,direction}}>
   <Text accessibilityRole="header" style={{textAlign,color:theme.foreground,fontSize:20,fontWeight:"700"}}>{ft("Explore")}</Text>
   {groupMatches.length>0&&<View style={{gap:6}}><Text accessibilityRole="header" style={{color:theme.muted,fontSize:14,fontWeight:"700"}}>HoopGroups</Text>{groupMatches.map(g=><CourtCardPress key={g.slug} accessibilityRole="link" onPress={()=>router.push({pathname:"/hoopgroups",params:{group:g.slug}})} style={{minHeight:48,paddingVertical:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.border}}><Text style={{color:theme.foreground,fontWeight:"700"}}>{g.name}</Text><Text style={{color:theme.muted,fontSize:12}}>{g.category}</Text></CourtCardPress>)}</View>}
   {searchFeed&&<CourtCardPress accessibilityRole="link" onPress={()=>router.push({pathname:"/feed",params:{q:feedTerm}})} style={{minHeight:48,paddingVertical:10,borderBottomWidth:StyleSheet.hairlineWidth,borderColor:theme.accent}}><Text style={{color:theme.foreground,fontWeight:"700"}}>HoopFeed · {ft("Search")}: {feedTerm}</Text></CourtCardPress>}
   {held.map(item=><View key={item.title} testID="feature-release-hold" style={{paddingVertical:8,gap:4}}>
     <Text style={{textAlign,color:theme.foreground,fontWeight:"700"}}>{ft(item.title)}</Text>
     <Text style={{textAlign,color:theme.muted}}>{ft("Not available in this iPhone build.")}</Text>
   </View>)}
   {[...new Set(visible.map(item=>item.group))].map(group=><View key={group} style={{gap:6}}>
     <Text accessibilityRole="header" style={{textAlign,color:theme.muted,fontSize:14,fontWeight:"700"}}>{ft(group)}</Text>
     {visible.filter(item=>item.group===group).map(item=><CourtCardPress key={item.title} accessibilityRole="link" accessibilityLabel={ft(item.title)} onPress={()=>router.push(item.href)} style={({pressed})=>({minHeight:52,paddingVertical:6,paddingHorizontal:8,borderRadius:14,borderWidth:StyleSheet.hairlineWidth,borderColor:theme.border,backgroundColor:pressed?theme.accentSurface:theme.surface,flexDirection:"row",alignItems:"center",gap:9})}><View accessible={false} style={{width:34,height:34,borderRadius:11,backgroundColor:theme.accentSurface,alignItems:"center",justifyContent:"center"}}><Ionicons name={featureIcons[item.title]??"basketball-outline"} size={19} color={theme.accentText}/></View><Text style={{flex:1,minWidth:0,textAlign,color:theme.foreground,fontSize:14,fontWeight:"700"}}>{ft(item.title)}</Text><Ionicons accessible={false} name={direction==="rtl"?"chevron-back":"chevron-forward"} size={15} color={theme.muted}/></CourtCardPress>)}
   </View>)}
 </View>;
}
