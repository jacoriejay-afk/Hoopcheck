import { orangeIdentity } from "../components/OrangeIdentityHeader";
import { useNativeLanguage } from "../src/native/NativeLanguageProvider";
import { nativeFeatureText } from "../src/native/featureCopy";
import {useEffect,useMemo,useState} from "react";
import {Text,View} from "react-native";
import {SafeAreaView} from "react-native-safe-area-context";
import {useRouter} from "expo-router";
import {supabase} from "../src/lib/supabase";
import {Button} from "../src/primitives";
import {useEntryTheme} from "../src/theme";
import {PlayerMarketPanel} from "../components/PlayerMarketPanel";
import {RecruiterMarketPanel} from "../components/RecruiterMarketPanel";
import {MarketAlertsPanel} from "../components/MarketAlertsPanel";
import {nativeMarketTransport} from "../src/native/playerMarketTransport";
import {PLAYER_MARKET_NAVIGATION_ACCEPTED,marketRole} from "../../../lib/player-market/player-market-release";
export default function PlayerMarketScreen(){
  const {language}=useNativeLanguage();
  const ft=(label:string)=>nativeFeatureText(language,label);
 const theme=useEntryTheme(),router=useRouter();
 if(!PLAYER_MARKET_NAVIGATION_ACCEPTED)return <SafeAreaView style={{flex:1,backgroundColor:theme.background,padding:16,gap:12}}><Text accessibilityRole="header" style={{color:theme.foreground,fontFamily:"HoopCheckDisplay",fontSize:28}}>Player Market</Text><Text style={{color:theme.muted}}>Player Market is not available yet.</Text><Button onPress={()=>router.replace("/players")}>{ft("Player directory")}</Button></SafeAreaView>;
 return <MarketAccount/>;
}
function MarketAccount(){
 const theme=useEntryTheme();
 const [account,setAccount]=useState<{id:string;role:"player"|"recruiter"}|null>(null),[ready,setReady]=useState(false),[showHQ,setShowHQ]=useState(false),[showAlerts,setShowAlerts]=useState(false);
 useEffect(()=>{let live=true;let revision=0;
 async function load(){const version=++revision;setAccount(null);setReady(false);setShowHQ(false);setShowAlerts(false);
 try{const {data,error}=await supabase.auth.getUser();if(error||!data.user||data.user.is_anonymous)return;
 const profile=await supabase.from("profiles").select("id,account_type").eq("id",data.user.id).maybeSingle();
 const {data:session}=await supabase.auth.getSession();const role=marketRole(profile.data?.account_type);
 if(live&&version===revision&&role&&!profile.error&&profile.data?.id===data.user.id&&session.session?.user.id===data.user.id)setAccount({id:data.user.id,role});
 }catch{}finally{if(live&&version===revision)setReady(true);}}
 const {data:subscription}=supabase.auth.onAuthStateChange(()=>{revision++;setAccount(null);setReady(false);setTimeout(()=>{if(live)void load();},0);});
 void load();return()=>{live=false;revision++;subscription.subscription.unsubscribe();};
 },[]);
 const transport=useMemo(()=>account?nativeMarketTransport(account.id):null,[account]);
 return <SafeAreaView edges={["left","right","bottom"]} style={{flex:1,backgroundColor:theme.dark?theme.background:orangeIdentity.lightBackground}}>{!ready?<Text style={{color:theme.foreground,padding:16}}>Checking market access…</Text>:!account||!transport?<Text accessibilityRole="alert" style={{color:theme.foreground,padding:16}}>Sign in with an eligible account to use Player Market.</Text>:<View key={account.id} style={{flex:1}}>{account.role==="recruiter"&&<View style={{padding:12}}><Button secondary onPress={()=>setShowHQ(v=>!v)}>{showHQ?"Player Market":"Recruiter HQ"}</Button></View>}{account.role==="player"&&<View style={{padding:12}}><Button secondary onPress={()=>setShowAlerts(v=>!v)}>{showAlerts?"Player Market":"Job alerts"}</Button></View>}{showAlerts&&account.role==="player"?<MarketAlertsPanel transport={transport}/>:showHQ&&account.role==="recruiter"?<RecruiterMarketPanel transport={transport}/>:<PlayerMarketPanel transport={transport} canPlay={account.role==="player"} canRecruit={account.role==="recruiter"}/>}</View>}</SafeAreaView>;
}
