import {useEffect,useRef,useState} from "react";
import {Text,View,ScrollView} from "react-native";
import {Button,Input,GlassCard} from "../../src/primitives";
import {useEntryTheme} from "../../src/theme";
import {useNativeAccount} from "../../src/native/useNativeAccount";
import {useActiveScreen} from "../../src/native/useActiveScreen";
import {useNativeLanguage} from "../../src/native/NativeLanguageProvider";
import {nativeFeatureText} from "../../src/native/featureCopy";
import {supabase} from "../../src/lib/supabase";
import {careerFollowing,type CareerFollow} from "../../../../lib/fan-career/client";
const ENABLED=process.env.EXPO_PUBLIC_HOOPCHECK_FAN_CAREER_ACCEPTED==="true";
type Op=Parameters<typeof careerFollowing>[2];
export default function CareerFollowingScreen(){
 const {account,loading,retry}=useNativeAccount(),t=useEntryTheme(),active=useActiveScreen();
 if(!ENABLED||account?.user.accountType!=="fan"||!active)return <View style={{padding:20,gap:12,backgroundColor:t.background,flex:1}}><Text style={{color:t.foreground}}>{loading?"Checking account…":"Career following is unavailable for this account."}</Text>{!account&&ENABLED&&<Button secondary onPress={retry}>Verify access again</Button>}</View>;
 return <Content key={account.user.id} owner={account.user.id}/>;
}
function Content({owner}:{owner:string}){
 const t=useEntryTheme(),{language}=useNativeLanguage(),ft=(s:string)=>nativeFeatureText(language,s);
 const [rows,setRows]=useState<CareerFollow[]|null>(null),[username,setUsername]=useState(""),[message,setMessage]=useState(""),[busy,setBusy]=useState(false);
 const pending=useRef<AbortController|null>(null),live=useRef(false);
 async function run(op:Op){
  if(!live.current||pending.current)return;
  const c=new AbortController();pending.current=c;const timer=setTimeout(()=>c.abort(),12000);
  setBusy(true);setMessage("");
  try{const result=await careerFollowing(supabase,owner,op,c.signal);if(live.current&&pending.current===c&&!c.signal.aborted){setRows(result);if(op.action==="follow")setUsername("");}}
  catch{if(live.current&&pending.current===c){setRows(null);setMessage("Career tracking could not be confirmed. Reload before trying again.");}}
  finally{clearTimeout(timer);if(pending.current===c){pending.current=null;if(live.current)setBusy(false);}}
 }
 useEffect(()=>{live.current=true;void run({action:"list"});
 const {data:{subscription}}=supabase.auth.onAuthStateChange((event,session)=>{if(!session||session.user.id!==owner||event==="SIGNED_OUT"||event==="USER_UPDATED"){live.current=false;pending.current?.abort();pending.current=null;setRows(null);setUsername("");setMessage("Verify your account again.");setBusy(false);}});
 return()=>{live.current=false;pending.current?.abort();pending.current=null;subscription.unsubscribe();};
 // Parent keys by account and unmounts when not active.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[owner]);
 return <ScrollView style={{backgroundColor:t.background,flex:1}} contentContainerStyle={{padding:18,gap:12,paddingBottom:100}}>
 <GlassCard style={{gap:12}}><Text accessibilityRole="header" style={{...t.type.section,color:t.foreground}}>{ft("Players I follow")}</Text><Text style={{...t.type.body,color:t.muted}}>{ft("Follow a verified player's public career by exact username. Private records and player profiles remain restricted.")}</Text>
 <Input accessibilityLabel={ft("Exact player username")} placeholder={ft("Exact player username")} value={username} maxLength={51} autoCapitalize="none" autoCorrect={false} editable={!busy} onChangeText={setUsername}/>
 <Button disabled={busy||!username.trim()||rows===null} onPress={()=>void run({action:"follow",username})}>{ft("Follow career")}</Button>
 {rows===null?<Button secondary disabled={busy} onPress={()=>void run({action:"list"})}>{ft(busy?"Loading…":"Reload career following")}</Button>:rows.length===0?<Text style={{color:t.muted}}>{ft("No careers followed yet.")}</Text>:rows.map(row=><View key={row.player_id} style={{gap:8,padding:12,borderWidth:1,borderColor:t.border,borderRadius:12}}>
 <Text style={{color:t.foreground,fontWeight:"700"}}>{row.available?row.display_name||ft("Verified player"):ft("Player unavailable")}</Text>
 <Text style={{color:t.muted}}>{row.available?row.team_name||ft("No public verified current club"):ft("No public information available")}</Text>
 <Button secondary disabled={busy} onPress={()=>void run({action:"unfollow",playerId:row.player_id})}>{ft("Unfollow career")}</Button></View>)}
 {message?<Text accessibilityLiveRegion="polite" style={{color:t.muted}}>{ft(message)}</Text>:null}</GlassCard></ScrollView>;
}
