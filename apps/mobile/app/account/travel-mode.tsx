import {useEffect,useRef,useState} from "react";
import { ScrollView, View, Switch } from "react-native";
import { AppText as Text } from "../../components/AppText";
import {useLocalSearchParams,useRouter} from "expo-router";
import {Button,GlassCard,Input} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {supabase} from "../../src/lib/supabase";
import {NATIVE2_ENABLED} from "../../src/lib/native2/contracts";
import {readManualTravel,saveManualTravel,type ManualTravel} from "../../src/native/travelMode";
import {worldTravelCountry} from "../../src/native/hoopWorld";
import {TravelDiscovery} from "../../components/TravelDiscovery";

export default function TravelModeScreen(){
 const t=useEntryTheme(),router=useRouter(),{account,loading,retry}=useNativeAccount();
 const {worldCountry}=useLocalSearchParams<{worldCountry?:string|string[]}>(),hint=worldTravelCountry(worldCountry);
 if(!NATIVE2_ENABLED.travelMode)return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:t.spacing.lg}}><GlassCard style={{gap:t.spacing.md}}><Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>Travel Mode is not available yet.</Text><Text style={{...t.type.body,color:t.muted}}>Manual country preferences will appear here when this feature is available.</Text><Button secondary onPress={()=>router.replace("/settings")}>Back to settings</Button></GlassCard></ScrollView>;
 if(!account)return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:t.spacing.lg,gap:t.spacing.md,width:"100%",maxWidth:640,alignSelf:"center"}}><Text style={{...t.type.ui,...t.type.body,color:t.foreground}}>{loading?"Checking your account…":"Verify access first."}</Text><Button secondary onPress={retry}>Retry account access</Button></ScrollView>;
 return <TravelContent key={account.user.id+":"+(hint??"")} owner={account.user.id} hint={hint}/>;
}
function TravelContent({owner,hint}:{owner:string;hint:string|null}){
 const t=useEntryTheme(),active=useActiveScreen();
 const [saved,setSaved]=useState<ManualTravel|null>(null),[enabled,setEnabled]=useState(false),[country,setCountry]=useState(""),[message,setMessage]=useState(""),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false);
 const pendingHint=useRef(hint);
 const scope=useRef(0),lock=useRef(false),mounted=useRef(true),saveAbort=useRef<AbortController|null>(null);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
  const {data}=supabase.auth.onAuthStateChange(event=>{
   if(event==="INITIAL_SESSION")return;
   scope.current++;saveAbort.current?.abort();setSaved(null);setEnabled(false);setCountry("");setMessage("");setRevision(v=>v+1);
  });
  return()=>data.subscription.unsubscribe();
 },[]);
 useEffect(()=>{
  const epoch=++scope.current;
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);
  setSaved(null);setEnabled(false);setCountry("");setMessage("");
  if(active&&!lock.current)void readManualTravel(supabase,owner,ctrl.signal,()=>scope.current===epoch).then(value=>{if(scope.current===epoch){const suggestion=pendingHint.current;pendingHint.current=null;setSaved(value);setEnabled(suggestion?true:value.enabled);setCountry(suggestion??value.countryCode??"");if(suggestion)setMessage("Country selected from HoopWorld. Save to update your private preference.");}}).catch(()=>{if(scope.current===epoch)setMessage("Unable to load your travel preferences.");}).finally(()=>clearTimeout(timer));
  return()=>{scope.current++;ctrl.abort();saveAbort.current?.abort();clearTimeout(timer);};
 },[owner,active,revision]);
 async function save(){
  if(!active||!saved||lock.current)return;
  lock.current=true;setBusy(true);setMessage("");
  const epoch=scope.current,controller=new AbortController();saveAbort.current=controller;
  try{const value=await saveManualTravel(supabase,owner,enabled,country,()=>scope.current===epoch,controller.signal);if(scope.current===epoch){setSaved(value);setEnabled(value.enabled);setCountry(value.countryCode??"");setMessage("Travel preference saved.");}}
  catch{if(scope.current===epoch){setSaved(null);setMessage("Could not confirm your saved preference. Reload before trying again.");}}
  finally{if(saveAbort.current===controller)saveAbort.current=null;lock.current=false;if(mounted.current){setBusy(false);if(scope.current!==epoch)setRevision(v=>v+1);}}
 }
 return <ScrollView keyboardShouldPersistTaps="handled" style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:t.spacing.lg,paddingBottom:120,gap:t.spacing.lg,width:"100%",maxWidth:640,alignSelf:"center"}}>
  <Text accessibilityRole="header" style={{...t.type.title,color:t.foreground}}>Travel Mode</Text>
  <Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Choose a country manually. HoopCheck does not request GPS, record travel history or change your public profile with this setting.</Text>
  {active&&saved?<GlassCard style={{gap:t.spacing.md}}>
   <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:t.spacing.md,minHeight:t.touch.standard}}><Text style={{...t.type.ui,...t.type.body,flex:1,minWidth:0,color:t.foreground,fontWeight:"700"}}>Enable manual Travel Mode</Text><Switch accessibilityLabel="Enable manual Travel Mode" disabled={busy} value={enabled} onValueChange={value=>{setEnabled(value);if(!value)setCountry("");}}/></View>
   {enabled?<><Text style={{...t.type.ui,...t.type.body,color:t.foreground}}>Country code (e.g. US, AZ, PT)</Text><Input accessibilityLabel="Country code" autoCapitalize="characters" autoCorrect={false} maxLength={2} value={country} editable={!busy} onChangeText={setCountry}/></>:<Text style={{...t.type.ui,...t.type.body,color:t.muted}}>Saving while disabled clears your saved country.</Text>}
   <Button disabled={busy||(enabled&&!/^[A-Za-z]{2}$/.test(country.trim()))} onPress={()=>void save()}>{busy?"Saving…":"Save travel preference"}</Button>
   <Text style={{...t.type.ui,...t.type.body,color:t.muted}}>This is a private preference. You can browse basketball directories for the saved country below.</Text>
  </GlassCard>:<Button secondary disabled={!active||busy} onPress={()=>setRevision(v=>v+1)}>Reload preferences</Button>}
  {active&&saved?.enabled&&saved.countryCode&&!busy&&enabled&&country.trim().toUpperCase()===saved.countryCode?<TravelDiscovery key={owner+":"+saved.countryCode} countryCode={saved.countryCode}/>:null}
  {message?<Text accessibilityLiveRegion="polite" style={{...t.type.ui,...t.type.body,color:t.foreground}}>{message}</Text>:null}
 </ScrollView>;
}
