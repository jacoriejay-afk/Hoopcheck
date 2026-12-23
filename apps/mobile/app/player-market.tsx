import {useNativeAccount} from "../src/native/useNativeAccount";
import { nativeDirection } from "../src/native/languageCopy";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import {useCallback,useMemo,useState} from "react";
import { ScrollView, View } from "react-native";
import { AppText as Text } from "../components/AppText";
import {SafeAreaView} from "react-native-safe-area-context";
import {useFocusEffect,useRouter} from "expo-router";
import {supabase} from "../src/lib/supabase";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {PlayerMarketPanel} from "../components/PlayerMarketPanel";
import {RecruiterMarketPanel} from "../components/RecruiterMarketPanel";
import {MarketAlertsPanel} from "../components/MarketAlertsPanel";
import {nativeMarketAvailability,nativeMarketTransport} from "../src/native/playerMarketTransport";
import {marketMembershipNeedsReview,readMarketAccess,type MarketAccess} from "../src/native/playerMarketAccess";
import {useNetwork} from "../src/native/network";
import {PLAYER_MARKET_NAVIGATION_ACCEPTED} from "../../../lib/player-market/player-market-release";

export default function PlayerMarketScreen(){
 const availability=nativeMarketAvailability();
 if(!PLAYER_MARKET_NAVIGATION_ACCEPTED||availability==="held")return <MarketStatus title="Player Market is not available yet" detail="Recruiting on this app is pending release approval. You can still browse public player profiles if your account allows it."/>;
 if(availability==="unconfigured")return <MarketStatus title="Player Market is temporarily unavailable" detail="The app could not connect to the recruiting service."/>;
 return <MarketAccount/>;
}
function MarketStatus({title,detail,retry,signIn,premium}:{title:string;detail?:string;retry?:()=>void;signIn?:boolean;premium?:boolean}){
 const theme=useEntryTheme(),router=useRouter();
 const {language}=useNativeLanguage();
 const direction=nativeDirection(language);
 const ft=(label:string)=>nativeFeatureText(language,label);
 return <SafeAreaView edges={["left","right","bottom"]} style={{flex:1,direction,backgroundColor:theme.background}}>
  <ScrollView contentContainerStyle={{width:"100%",maxWidth:640,alignSelf:"center",padding:16,paddingBottom:32,gap:12}} keyboardShouldPersistTaps="handled">
  <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={{color:theme.foreground,fontSize:18,fontWeight:"700"}}>{ft(title)}</Text>
  {detail?<Text style={{color:theme.muted}}>{ft(detail)}</Text>:null}
  {retry?<Button secondary onPress={retry}>{ft("Try again")}</Button>:null}
  {signIn?<Button onPress={()=>router.push("/sign-in")}>{ft("Sign in")}</Button>:null}
  {premium?<Button onPress={()=>router.push("/membership")}>{ft("Membership")}</Button>:null}
  <Button secondary onPress={()=>router.push("/players")}>{ft("Player directory")}</Button>
  </ScrollView>
 </SafeAreaView>;
}
function MarketAccount(){
 const theme=useEntryTheme(),router=useRouter();
 const {language}=useNativeLanguage();
 const direction=nativeDirection(language);
 const {offline}=useNetwork();
 const {account:verifiedAccount}=useNativeAccount();
 const [access,setAccess]=useState<MarketAccess>({kind:"loading"}),[revision,setRevision]=useState(0),[showHQ,setShowHQ]=useState(false),[showAlerts,setShowAlerts]=useState(false);
 useFocusEffect(useCallback(()=>{
  if(offline){setAccess({kind:"loading"});setShowHQ(false);setShowAlerts(false);return;}
  let live=true,loadSequence=0;
  let controller:AbortController|undefined;
  let scheduled:ReturnType<typeof setTimeout>|undefined;
  function load(){
   if(!live)return;
   const version=++loadSequence;
   controller?.abort();
   const request=new AbortController();
   controller=request;
   setAccess({kind:"loading"});setShowHQ(false);setShowAlerts(false);
   void readMarketAccess(supabase,request.signal).then(result=>{
    if(live&&version===loadSequence&&!request.signal.aborted)setAccess(result);
   });
  }
  const {data}=supabase.auth.onAuthStateChange(event=>{
   if(event==="INITIAL_SESSION"||event==="TOKEN_REFRESHED")return;
   loadSequence++;
   controller?.abort();
   setAccess({kind:"loading"});
   clearTimeout(scheduled);
   scheduled=setTimeout(load,0);
  });
  load();
  return()=>{live=false;controller?.abort();clearTimeout(scheduled);data.subscription.unsubscribe();};
 },[offline,revision]));
 const account=access.kind==="eligible"?access.account:null;
 const transport=useMemo(()=>account?nativeMarketTransport(account.id):null,[account]);
 if(offline)return <MarketStatus title="You’re offline" detail="Reconnect to check Player Market access."/>;
 if(access.kind==="loading")return <MarketStatus title="Checking market access…"/>;
 if(access.kind==="signed-out")return <MarketStatus title="Sign in to use Player Market" signIn/>;
 if(access.kind==="ineligible")return <MarketStatus title="Player Market isn’t available for this account type" detail="Recruiting is available to eligible players, coaches, agents, scouts and team managers."/>;
 if(marketMembershipNeedsReview(access,verifiedAccount))return <MarketStatus title="Could not verify market access" detail="Your account shows Premium, but Player Market could not verify an active membership. Try again before changing your membership." retry={()=>setRevision(n=>n+1)}/>;
 if(access.kind==="premium-required")return <MarketStatus title="Player Market requires Premium" premium/>;
 if(access.kind==="error"||!account||!transport)return <MarketStatus title="Could not verify market access" detail="This isn’t a decision about your eligibility." retry={()=>setRevision(n=>n+1)}/>;
 return <SafeAreaView edges={["left","right","bottom"]} style={{flex:1,direction,backgroundColor:theme.background}}><View key={account.id} style={{flex:1}}>{account.role==="recruiter"&&<View style={{padding:12}}><Button secondary onPress={()=>setShowHQ(v=>!v)}>{showHQ?"Player Market":"Recruiter HQ"}</Button></View>}{account.role==="player"&&<View style={{padding:12}}><Button secondary onPress={()=>setShowAlerts(v=>!v)}>{showAlerts?"Player Market":"Job alerts"}</Button><Button secondary onPress={()=>router.push("/account/network?kind=agents")}>{nativeFeatureText(language,"Agents & Scouts")}</Button></View>}{showAlerts&&account.role==="player"?<MarketAlertsPanel direction={direction} transport={transport}/>:showHQ&&account.role==="recruiter"?<RecruiterMarketPanel direction={direction} transport={transport} showPremiumBoard={process.env.EXPO_PUBLIC_HOOPCHECK_PREMIUM_RECRUITING_BOARD==="true"&&verifiedAccount?.user.id===account.id&&verifiedAccount.user.accountType==="manager"&&verifiedAccount.hasPaidMembership&&verifiedAccount.tier==="premium"}/>:<PlayerMarketPanel initialDivision={account.division} direction={direction} ownerId={account.id} transport={transport} canPlay={account.role==="player"} canRecruit={account.role==="recruiter"}/>}</View></SafeAreaView>;
}
