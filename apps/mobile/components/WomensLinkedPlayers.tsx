import {useEffect,useState} from "react";
import {Text,View} from "react-native";
import {useRouter} from "expo-router";
import {useNativeAccount} from "../src/native/useNativeAccount";
import {useActiveScreen} from "../src/native/useActiveScreen";
import {useEntryTheme} from "../src/theme";
import {courtsideFeatures} from "../src/native/courtsideFeatures";
import {canBrowsePlayers} from "../src/native/playerProfiles";
import {readWomensLinkedPlayers} from "../src/native/womensLinkedPlayers";
import {supabase} from "../src/lib/supabase";
import {Button,PressableCard,SectionHeader} from "../src/primitives";
import {Skeleton} from "./Motion";
export function WomensLinkedPlayers({teamId,offline}:{teamId:string;offline:boolean}){
 const {account}=useNativeAccount(),active=useActiveScreen(),theme=useEntryTheme(),router=useRouter();
 const uid=account?.user.id,role=account?.user.accountType,allowed=canBrowsePlayers(role),enabled=courtsideFeatures.teamRosterHistory;
 const [page,setPage]=useState(0),[revision,setRevision]=useState(0),[authRevision,setAuthRevision]=useState(0);
 const scope=JSON.stringify([teamId,uid,role,page,revision,authRevision]);
 const [snapshot,setSnapshot]=useState<{scope:string;data:Awaited<ReturnType<typeof readWomensLinkedPlayers>>|null}|null>(null);
 useEffect(()=>{
  if(!enabled)return;
  const {data:{subscription}}=supabase.auth.onAuthStateChange(event=>{if(event!=="INITIAL_SESSION"){setSnapshot(null);setAuthRevision(n=>n+1);}});
  return()=>subscription.unsubscribe();
 },[enabled]);
 useEffect(()=>{
  let live=true;const controller=new AbortController();setSnapshot(null);
  if(enabled&&active&&!offline&&allowed&&uid&&role){
   void readWomensLinkedPlayers(supabase,teamId,{id:uid,accountType:role},controller.signal,page).then(data=>{if(live&&!controller.signal.aborted)setSnapshot({scope,data});},()=>{if(live&&!controller.signal.aborted)setSnapshot({scope,data:null});});
  }
  return()=>{live=false;controller.abort();};
 },[teamId,uid,role,page,scope,active,offline,allowed,enabled]);
 if(!enabled||!allowed||!active)return null;
 const current=!offline&&snapshot?.scope===scope?snapshot:null;
 return <View style={{gap:theme.spacing.md}}>
  <SectionHeader>Players associated with this club</SectionHeader>
  <Text style={{color:theme.muted}}>Public player profiles linked to this women’s club. This is not a verified current roster or independently confirmed transfer list.</Text>
  {offline?<Text style={{color:theme.muted}}>Reconnect to research public player profiles.</Text>:!current?<Skeleton review/>:!current.data?<><Text accessibilityRole="alert" style={{color:theme.muted}}>Roster research could not be confirmed.</Text><Button secondary onPress={()=>setRevision(n=>n+1)}>Retry roster research</Button></>:<>
   {current.data.players.length?current.data.players.map(player=><PressableCard key={player.id} accessibilityRole="link" onPress={()=>router.push({pathname:"/players/[id]",params:{id:player.id}})}><Text style={{color:theme.foreground,...theme.type.section}}>{player.name}</Text><Text style={{color:theme.muted}}>{player.position||"Position not listed"}</Text></PressableCard>):<Text style={{color:theme.muted}}>No public player profiles are currently linked to this club.</Text>}
   
   <Button secondary onPress={()=>setRevision(n=>n+1)}>Refresh roster research</Button>
  </>}
  <View style={{gap:8}}><Text accessibilityLiveRegion="polite" style={{color:theme.muted}}>Page {page+1}</Text><Button secondary disabled={page===0} onPress={()=>setPage(n=>Math.max(0,n-1))}>Previous</Button><Button secondary disabled={!current?.data?.limited||page>=100} onPress={()=>setPage(n=>n+1)}>Next</Button></View>
 </View>;
}
