import { gameSchedulePublished } from "../../../../lib/game-schedule/release";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Platform, ScrollView, View } from "react-native";
import { AppText as Text } from "../../components/AppText";
import {Stack,useRouter} from "expo-router";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {nativeArenaSelfEnabled} from "../../src/native/arenaSelfCheckIn";
import {NATIVE2_ENABLED} from "../../src/lib/native2/contracts";
import {ArenaSelfAttendance} from "../../components/ArenaSelfAttendance";
import {Button} from "../../src/primitives";
import {ArenaNearbyTeams} from "../../components/ArenaNearbyTeams";
const personalWriteEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_CHECKIN_ENABLED==="true";
const personalPrivacyEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_PRIVACY_ENABLED==="true";
const personalEnabled=personalWriteEnabled||personalPrivacyEnabled;
const privacyEnabled=process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_SELF_PRIVACY_ENABLED==="true";
export default function MyAttendance(){
 const t=useEntryTheme(),router=useRouter(),{account,loading}=useNativeAccount(),insets=useSafeAreaInsets();
 const eligible=!!account?.features.canUseLiveGameHub&&["player","fan"].includes(account.user.accountType);
 const allowed=nativeArenaSelfEnabled&&eligible;
 const cardStyle={gap:8,padding:14,borderWidth:1,borderColor:t.border,borderRadius:t.radius.card,backgroundColor:t.surface};
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:16,gap:12,paddingBottom:Platform.OS==="ios"?insets.bottom+100:100,width:"100%",maxWidth:680,alignSelf:"center"}}>
  <Stack.Screen options={{title:"Arena Check-in"}}/>
  <Text style={{color:t.muted,fontSize:12,fontWeight:"700"}}>GAME DAY · ATTENDANCE</Text>
  <Text accessibilityRole="header" style={{color:t.foreground,fontSize:24,fontWeight:"800"}}>Arena Check-in</Text>
  <Text style={{color:t.muted}}>Choose how to record your attendance. Only approved venue evidence can produce verified attendance.</Text>
  {account?<View style={{gap:12}}>
   <ArenaNearbyTeams key={account.user.id}/>
   <View style={cardStyle}>
    <Text accessibilityRole="header" style={{color:t.foreground,fontSize:17,fontWeight:"800"}}>Personal Check-in</Text>
    <Text style={{color:t.muted}}>Unlisted game · Private · Unverified</Text>
    {personalEnabled?<Button secondary onPress={()=>router.push("/account/personal-attendance")}>{personalWriteEnabled?"Personal Check-in & privacy":"View private attendance history"}</Button>:<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>Not enabled in this release. No personal check-in will be recorded.</Text>}
   </View>
   <View style={cardStyle}>
    <Text accessibilityRole="header" style={{color:t.foreground,fontSize:17,fontWeight:"800"}}>Self Check-in</Text>
    <Text style={{color:t.muted}}>Listed game · Private · Unverified</Text>
    {gameSchedulePublished ? (allowed?<Button secondary onPress={()=>router.push("/fan-live")}>Choose a listed game</Button>:<Text style={{color:t.muted}}>New listed-game attendance is unavailable for this account.</Text>) : <Text style={{color:t.muted}}>Listed-game check-in is paused with Game Schedule.</Text>}
    {privacyEnabled?<Button secondary onPress={()=>router.push("/account/attendance-privacy")}>Listed-game attendance privacy</Button>:null}
   </View>
   <View style={cardStyle}>
    <Text accessibilityRole="header" style={{color:t.foreground,fontSize:17,fontWeight:"800"}}>Verified Check-in</Text>
    <Text style={{color:t.muted}}>Authorized venue · Evidence required. A submitted request is not verified attendance.</Text>
    {gameSchedulePublished&&NATIVE2_ENABLED.arenaCheckIn&&eligible?<Button secondary onPress={()=>router.push("/fan-live")}>Check venue availability in Game Schedule</Button>:<Text style={{color:t.muted}}>Restricted availability · requires an eligible account and an approved venue.</Text>}
   </View>
   {allowed?<ArenaSelfAttendance key={account.user.id} owner={account.user.id} gameId="" historyOnly/>:null}
  </View>:<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{loading?"Checking attendance eligibility…":"Sign in to access attendance and privacy controls."}</Text>}
 </ScrollView>;
}
