import {useEffect,useRef,useState} from "react";
import {ScrollView,Text,TextInput,View,Switch} from "react-native";
import {useRouter} from "expo-router";
import {Button,GlassCard} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {supabase} from "../../src/lib/supabase";
import {NATIVE2_ENABLED} from "../../src/lib/native2/contracts";
import {readManualTravel,saveManualTravel,type ManualTravel} from "../../src/native/travelMode";
import {TravelDiscovery} from "../../components/TravelDiscovery";

export default function TravelModeScreen(){
 const t=useEntryTheme(),router=useRouter(),{account,loading,retry}=useNativeAccount();
 if(!NATIVE2_ENABLED.travelMode)return <View style={{flex:1,padding:20,gap:12,backgroundColor:t.background}}><Text style={{color:t.foreground}}>Travel Mode is not available yet.</Text><Button secondary onPress={()=>router.replace("/settings")}>Back to settings</Button></View>;
 if(!account)return <View style={{flex:1,padding:20,gap:12,backgroundColor:t.background}}><Text style={{color:t.foreground}}>{loading?"Checking your account…":"Verify access first."}</Text><Button secondary onPress={retry}>Retry account access</Button></View>;
 return <TravelContent key={account.user.id} owner={account.user.id}/>;
}
function TravelContent({owner}:{owner:string}){
 const t=useEntryTheme(),active=useActiveScreen();
 const [saved,setSaved]=useState<ManualTravel|null>(null),[enabled,setEnabled]=useState(false),[country,setCountry]=useState(""),[message,setMessage]=useState(""),[revision,setRevision]=useState(0),[busy,setBusy]=useState(false);
 const scope=useRef(0),lock=useRef(false),mounted=useRef(true);
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;};},[]);
 useEffect(()=>{
  const epoch=++scope.current;
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),15000);
  setSaved(null);setEnabled(false);setCountry("");setMessage("");
  if(active&&!lock.current)void readManualTravel(supabase,owner,ctrl.signal,()=>scope.current===epoch).then(value=>{if(scope.current===epoch){setSaved(value);setEnabled(value.enabled);setCountry(value.countryCode??"");}}).catch(()=>{if(scope.current===epoch)setMessage("Unable to load your travel preferences.");}).finally(()=>clearTimeout(timer));
  return()=>{scope.current++;ctrl.abort();clearTimeout(timer);};
 },[owner,active,revision]);
 async function save(){
  if(!active||!saved||lock.current)return;
  lock.current=true;setBusy(true);setMessage("");
  const epoch=scope.current;
  try{const value=await saveManualTravel(supabase,owner,enabled,country,()=>scope.current===epoch);if(scope.current===epoch){setSaved(value);setEnabled(value.enabled);setCountry(value.countryCode??"");setMessage("Travel preference saved.");}}
  catch{if(scope.current===epoch){setSaved(null);setMessage("Could not confirm your saved preference. Reload before trying again.");}}
  finally{lock.current=false;if(mounted.current){setBusy(false);if(scope.current!==epoch)setRevision(v=>v+1);}}
 }
 return <ScrollView style={{flex:1,backgroundColor:t.background}} contentContainerStyle={{padding:20,paddingBottom:120,gap:16}}>
  <Text accessibilityRole="header" style={{color:t.foreground,fontSize:26,fontWeight:"800"}}>Travel Mode</Text>
  <Text style={{color:t.muted}}>Choose a country manually. HoopCheck does not request GPS, record travel history or change your public profile with this setting.</Text>
  {active&&saved?<GlassCard>
   <View style={{flexDirection:"row",alignItems:"center",justifyContent:"space-between",gap:12}}><Text style={{flex:1,color:t.foreground,fontWeight:"700"}}>Enable manual Travel Mode</Text><Switch accessibilityLabel="Enable manual Travel Mode" disabled={busy} value={enabled} onValueChange={value=>{setEnabled(value);if(!value)setCountry("");}}/></View>
   {enabled?<><Text style={{color:t.foreground}}>Country code (e.g. US, AZ, PT)</Text><TextInput accessibilityLabel="Country code" autoCapitalize="characters" autoCorrect={false} maxLength={2} value={country} editable={!busy} onChangeText={setCountry} style={{color:t.foreground,borderColor:t.border,borderWidth:1,borderRadius:12,minHeight:48,padding:12}}/></>:<Text style={{color:t.muted}}>Saving while disabled clears your saved country.</Text>}
   <Button disabled={busy||(enabled&&!/^[A-Za-z]{2}$/.test(country.trim()))} onPress={()=>void save()}>{busy?"Saving…":"Save travel preference"}</Button>
   <Text style={{color:t.muted}}>This is a private preference. You can browse basketball directories for the saved country below.</Text>
  </GlassCard>:<Button secondary disabled={!active||busy} onPress={()=>setRevision(v=>v+1)}>Reload preferences</Button>}
  {active&&saved?.enabled&&saved.countryCode&&!busy&&enabled&&country.trim().toUpperCase()===saved.countryCode?<TravelDiscovery key={owner+":"+saved.countryCode} countryCode={saved.countryCode}/>:null}
  {message?<Text accessibilityLiveRegion="polite" style={{color:t.foreground}}>{message}</Text>:null}
 </ScrollView>;
}
