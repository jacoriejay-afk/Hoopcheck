import { useEffect } from "react";
import { usePathname, useRouter, type ErrorBoundaryProps } from "expo-router";
import { View, Text, Pressable, useColorScheme } from "react-native";
import { Sentry } from "../src/native/telemetry";

const reported = new WeakSet<Error>();
export function RouteErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  const router=useRouter(),path=usePathname(),dark=useColorScheme()==="dark";
  const background=dark?"#191919":"#F7F3EF",foreground=dark?"#F7F7F7":"#191919";
  useEffect(()=>{
    if(reported.has(error))return;
    reported.add(error);
    Sentry.captureException(error);
  },[error]);
  return <View testID="route-recovery" style={{flex:1,justifyContent:"center",alignItems:"center",gap:12,padding:24,backgroundColor:background}}>
    <Text accessibilityRole="alert" style={{color:foreground,fontSize:18,fontWeight:"700",textAlign:"center"}}>This screen couldn’t open.</Text>
    <Text style={{color:foreground,textAlign:"center"}}>Retry this screen without restarting HoopCheck.</Text>
    <Pressable accessibilityRole="button" onPress={()=>void retry()} style={{minHeight:48,justifyContent:"center",paddingHorizontal:20,backgroundColor:"#FF4D14",borderRadius:24}}>
      <Text style={{color:"#191919",fontWeight:"700"}}>Try again</Text>
    </Pressable>
    <Pressable accessibilityRole="button" onPress={()=>router.canGoBack()?router.back():router.replace(path==="/dashboard"?"/search":"/dashboard")} style={{minHeight:48,justifyContent:"center",paddingHorizontal:20}}>
      <Text style={{color:foreground,fontWeight:"700"}}>Go back</Text>
    </Pressable>
  </View>;
}
