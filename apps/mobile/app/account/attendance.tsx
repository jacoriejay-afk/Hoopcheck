import {ScrollView,Text,View} from "react-native";
import {Stack,useRouter} from "expo-router";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {nativeArenaSelfEnabled} from "../../src/native/arenaSelfCheckIn";
import {ArenaSelfAttendance} from "../../components/ArenaSelfAttendance";
import {Button} from "../../src/primitives";
export default function MyAttendance(){
 const t=useEntryTheme(),router=useRouter(),{account}=useNativeAccount();
 const allowed=nativeArenaSelfEnabled&&account?.features.canUseLiveGameHub&&["player","fan"].includes(account.user.accountType);
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:16,gap:12}}>
  <Stack.Screen options={{title:"My attendance"}}/>
  <Text accessibilityRole="header" style={{color:t.foreground,fontSize:24,fontWeight:"800"}}>My attendance</Text>
  <Text style={{color:t.muted}}>Private self-reported attendance. These records do not count as verified attendance.</Text>
  {allowed&&account?<ArenaSelfAttendance key={account.user.id} owner={account.user.id} gameId="" historyOnly/>:<Text style={{color:t.muted}}>Attendance history is unavailable for this account.</Text>}
  {(process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_CHECKIN_ENABLED==="true"||process.env.EXPO_PUBLIC_HOOPCHECK_ARENA_PERSONAL_PRIVACY_ENABLED==="true")&&account&&<Button secondary onPress={()=>router.push("/account/personal-attendance")}>Personal Check-in & privacy</Button>}
  <Button secondary onPress={()=>router.push("/fan-live")}>Open Live Games</Button>
 </ScrollView>;
}
